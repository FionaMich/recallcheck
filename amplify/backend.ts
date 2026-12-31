import { defineBackend } from '@aws-amplify/backend'
import { Duration, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib'
import * as bedrock from 'aws-cdk-lib/aws-bedrock'
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch'
import { SnsAction } from 'aws-cdk-lib/aws-cloudwatch-actions'
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb'
import * as events from 'aws-cdk-lib/aws-events'
import * as targets from 'aws-cdk-lib/aws-events-targets'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as kms from 'aws-cdk-lib/aws-kms'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as sns from 'aws-cdk-lib/aws-sns'
import * as sqs from 'aws-cdk-lib/aws-sqs'
import { auth } from './auth/resource'
import { data } from './data/resource'
import { ask } from './functions/ask/resource'
import { checker } from './functions/checker/resource'
import { evaluator } from './functions/evaluator/resource'
import { indexer } from './functions/indexer/resource'
import { matcher } from './functions/matcher/resource'
import { notifier } from './functions/notifier/resource'
import { publicApi } from './functions/public-api/resource'
import { recall } from './functions/recall/resource'
import { signer } from './functions/signer/resource'
import { watcherCa, watcherEu, watcherUs } from './functions/watcher/resource'
import { writer } from './functions/writer/resource'

const backend = defineBackend({ auth, data, watcherUs, watcherCa, watcherEu, matcher, checker, signer, writer, notifier, recall, publicApi, indexer, ask, evaluator })

Tags.of(backend.stack).add('project', 'recallcheck')

// ---------------------------------------------------------------- Auth hardening
const { cfnIdentityPool, cfnUserPool } = backend.auth.resources.cfnResources
cfnIdentityPool.allowUnauthenticatedIdentities = false // public pages use the public API, not guest identities
cfnUserPool.policies = {
  passwordPolicy: { minimumLength: 12, requireLowercase: true, requireUppercase: true, requireNumbers: true, requireSymbols: false },
}

// ---------------------------------------------------------------- Data: recovery
// Accounts, households, medicines and alerts now live in the Amplify Gen 3 database (migrations/). These tables
// and the Cognito pool hold what was saved before the move, and nothing reads them; AppSync still serves Ask.
for (const table of Object.values(backend.data.resources.cfnResources.amplifyDynamoDbTables)) {
  table.pointInTimeRecoveryEnabled = true
}

// ---------------------------------------------------------------- Pipeline resources
// They live in the functions' own stack (the data stack, via resourceGroupName): the bus's rules point
// at the functions and the functions point at the bus, which across two stacks would be a cycle.
const fn = {
  watcherUs: backend.watcherUs.resources.lambda,
  watcherCa: backend.watcherCa.resources.lambda,
  watcherEu: backend.watcherEu.resources.lambda,
  matcher: backend.matcher.resources.lambda,
  checker: backend.checker.resources.lambda,
  signer: backend.signer.resources.lambda,
  writer: backend.writer.resources.lambda,
  notifier: backend.notifier.resources.lambda,
  recall: backend.recall.resources.lambda,
  publicApi: backend.publicApi.resources.lambda,
  indexer: backend.indexer.resources.lambda,
  ask: backend.ask.resources.lambda,
  evaluator: backend.evaluator.resources.lambda,
}
const pipeline = Stack.of(fn.matcher)

/** The archive of recall notices, keyed by SHA-256. Versioned and retained: it is the evidence behind every alert. */
const noticeBucket = new s3.Bucket(pipeline, 'NoticeArchive', {
  versioned: true,
  encryption: s3.BucketEncryption.S3_MANAGED,
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  removalPolicy: RemovalPolicy.RETAIN,
})

/** Signed receipts. Public data only; written once per receipt. */
const receipts = new dynamodb.Table(pipeline, 'Receipts', {
  partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
  billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
  pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
  removalPolicy: RemovalPolicy.RETAIN,
})

/** ECDSA P-256 signing key. The private half never leaves KMS; the public half is served as a JWKS. */
const signingKey = new kms.Key(pipeline, 'AlertSigningKey', {
  keySpec: kms.KeySpec.ECC_NIST_P256,
  keyUsage: kms.KeyUsage.SIGN_VERIFY,
  description: 'RecallCheck alert receipts (ES256)',
  removalPolicy: RemovalPolicy.RETAIN,
})

const bus = new events.EventBus(pipeline, 'Bus')
const deadLetters = new sqs.Queue(pipeline, 'PipelineDeadLetters', {
  retentionPeriod: Duration.days(14),
  encryption: sqs.QueueEncryption.SQS_MANAGED,
  enforceSSL: true,
})

const route = (detailType: string, target: lambda.IFunction) =>
  new events.Rule(pipeline, `Route${detailType.replace(/\W/g, '')}`, {
    eventBus: bus,
    eventPattern: { source: ['recallcheck.pipeline'], detailType: [detailType] },
    targets: [new targets.LambdaFunction(target, { retryAttempts: 4, maxEventAge: Duration.hours(6), deadLetterQueue: deadLetters })],
  })
route('RecallNotice.v1', fn.matcher)
// The same notice is indexed for search; a second rule, so one consumer's failure never holds up the other.
new events.Rule(pipeline, 'RouteRecallNoticeToIndexer', {
  eventBus: bus,
  eventPattern: { source: ['recallcheck.pipeline'], detailType: ['RecallNotice.v1'] },
  targets: [new targets.LambdaFunction(fn.indexer, { retryAttempts: 4, maxEventAge: Duration.hours(6), deadLetterQueue: deadLetters })],
})
route('MatchHypothesis.v1', fn.checker)
route('CheckedMatch.v1', fn.signer)
route('AlertSigned.v1', fn.writer)
route('AlertPublished.v1', fn.notifier)

// ---------------------------------------------------------------- Guardrail
// Personal data is blocked or masked before any model reads it; denied topics keep alerts to recall facts.
const guardrailStack = backend.createStack('Guardrail')
const guardrail = new bedrock.CfnGuardrail(guardrailStack, 'Guardrail', {
  name: `recallcheck-${Stack.of(guardrailStack).stackName.slice(-12)}`.replace(/[^a-zA-Z0-9-_]/g, '-'),
  description: 'RecallCheck: no personal data in or out, no treatment advice',
  blockedInputMessaging: 'This request contained information RecallCheck does not send to a model.',
  blockedOutputsMessaging: 'This draft was blocked; a fixed alert is used instead.',
  sensitiveInformationPolicyConfig: {
    piiEntitiesConfig: [
      { type: 'NAME', action: 'ANONYMIZE' },
      { type: 'EMAIL', action: 'BLOCK' },
      { type: 'PHONE', action: 'BLOCK' },
      { type: 'ADDRESS', action: 'BLOCK' },
      { type: 'AGE', action: 'ANONYMIZE' },
      { type: 'US_SOCIAL_SECURITY_NUMBER', action: 'BLOCK' },
      { type: 'CA_HEALTH_NUMBER', action: 'BLOCK' },
    ],
  },
  topicPolicyConfig: {
    topicsConfig: [
      {
        name: 'TreatmentAdvice',
        type: 'DENY',
        definition: 'Telling a person to stop, start, change or double a medicine or its dose.',
        examples: ['Stop taking your tablets now.', 'Take two capsules instead of one.'],
      },
    ],
  },
  contentPolicyConfig: {
    filtersConfig: (['HATE', 'INSULTS', 'SEXUAL', 'VIOLENCE', 'MISCONDUCT'] as const).map((type) => ({
      type,
      inputStrength: 'HIGH',
      outputStrength: 'HIGH',
    })),
  },
})
const guardrailVersion = new bedrock.CfnGuardrailVersion(guardrailStack, 'GuardrailVersion', {
  guardrailIdentifier: guardrail.attrGuardrailId,
  description: 'Pinned for the agents',
})

// ---------------------------------------------------------------- Budget alarm
// Not here: CloudFormation in eu-north-1 has no AWS::Budgets::Budget. Budgets is a global API, so
// scripts/budget.sh creates the alarm once (make budget).

// ---------------------------------------------------------------- Wiring and least privilege
type FnName = keyof typeof fn
// addEnvironment lives on Amplify's function objects; the CDK IFunction type does not expose it.
const setEnv = (names: FnName[], vars: Record<string, string>) => {
  for (const n of names) for (const [key, value] of Object.entries(vars)) backend[n].addEnvironment(key, value)
}

setEnv(Object.keys(fn) as FnName[], { EVENT_BUS_NAME: bus.eventBusName, NOTICE_BUCKET: noticeBucket.bucketName })
for (const f of [fn.watcherUs, fn.watcherCa, fn.watcherEu, fn.matcher, fn.checker, fn.signer, fn.writer, fn.recall]) bus.grantPutEventsTo(f)

for (const w of [fn.watcherUs, fn.watcherCa, fn.watcherEu]) {
  noticeBucket.grantPut(w)
  noticeBucket.grantRead(w) // the conditional put needs to see an existing object
}
for (const f of [fn.matcher, fn.checker, fn.signer, fn.writer, fn.recall, fn.publicApi]) noticeBucket.grantRead(f)

// The Gen 3 database, reached with each agent's own role. `make deploy` reads both values from the live app.
const gen3Url = process.env.RECALLCHECK_BACKEND_URL
const gen3Arn = process.env.RECALLCHECK_BACKEND_ARN
if (!gen3Url || !gen3Arn) throw new Error('Set RECALLCHECK_BACKEND_URL and RECALLCHECK_BACKEND_ARN: use make deploy, not ampx on its own.')
setEnv(['matcher', 'checker', 'signer', 'writer', 'notifier'], { AMPLIFY_BACKEND_URL: gen3Url })
for (const f of [fn.matcher, fn.checker, fn.signer, fn.writer, fn.notifier]) {
  f.addToRolePolicy(new iam.PolicyStatement({ actions: ['amplifygen3:Connect'], resources: [gen3Arn] }))
}

setEnv(['signer', 'publicApi'], { RECEIPTS_TABLE: receipts.tableName, SIGNING_KEY_ID: signingKey.keyId })
receipts.grantWriteData(fn.signer)
receipts.grantReadData(fn.publicApi)
signingKey.grant(fn.signer, 'kms:Sign')
signingKey.grant(fn.publicApi, 'kms:GetPublicKey')

// ---------------------------------------------------------------- Alert email (Resend)
// The key lives in SSM, set by a person (`make email-key`); missing, the Notifier skips and logs.
const resendKeyParam = '/recallcheck/resend-api-key'
setEnv(['notifier'], {
  RESEND_KEY_PARAM: resendKeyParam,
  // Resend's shared sender until a domain is verified; it then delivers only to the Resend account's own address.
  EMAIL_FROM: process.env.RECALLCHECK_EMAIL_FROM ?? 'RecallCheck <onboarding@resend.dev>',
  // make deploy sets RECALLCHECK_SITE_URL to the public site.
  SITE_URL: process.env.RECALLCHECK_SITE_URL ?? 'http://localhost:5179',
})
fn.notifier.addToRolePolicy(
  new iam.PolicyStatement({
    actions: ['ssm:GetParameter'],
    resources: [`arn:aws:ssm:${Stack.of(pipeline).region}:${Stack.of(pipeline).account}:parameter${resendKeyParam}`],
  }),
)

const region = Stack.of(pipeline).region
const account = Stack.of(pipeline).account
setEnv(['watcherUs', 'matcher', 'checker', 'writer', 'indexer', 'ask', 'evaluator'], {
  GUARDRAIL_ID: guardrail.attrGuardrailId,
  GUARDRAIL_VERSION: guardrailVersion.attrVersion,
  BEDROCK_REGION: region,
})
for (const f of [fn.watcherUs, fn.matcher, fn.checker, fn.writer]) {
  f.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
      resources: [
        `arn:aws:bedrock:${region}:${account}:inference-profile/eu.amazon.nova-*`,
        `arn:aws:bedrock:${region}:${account}:inference-profile/eu.anthropic.claude-opus-4-6-v1`,
        // EU cross-Region profiles route to these Regions' foundation models (aws bedrock list-inference-profiles).
        ...['eu-north-1', 'eu-west-1', 'eu-west-3', 'eu-central-1', 'eu-south-1', 'eu-south-2'].map(
          (r) => `arn:aws:bedrock:${r}::foundation-model/*`,
        ),
      ],
    }),
  )
  f.addToRolePolicy(new iam.PolicyStatement({ actions: ['bedrock:ApplyGuardrail'], resources: [guardrail.attrGuardrailArn] }))
}

// ---------------------------------------------------------------- Ask the recalls (hybrid RAG)
noticeBucket.grantPut(fn.indexer, 'index/*')
noticeBucket.grantRead(fn.indexer)
noticeBucket.grantRead(fn.ask, 'index/*')
for (const f of [fn.indexer, fn.ask, fn.evaluator]) {
  f.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel'],
      resources: [`arn:aws:bedrock:${region}::foundation-model/amazon.titan-embed-text-v2:0`],
    }),
  )
}
// Ask answers the public's questions and the Evaluator the golden ones: Nova Lite through the EU profile, and the Guardrail.
for (const f of [fn.ask, fn.evaluator]) {
  f.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel'],
      resources: [
        `arn:aws:bedrock:${region}:${account}:inference-profile/eu.amazon.nova-lite-v1:0`,
        ...['eu-north-1', 'eu-west-1', 'eu-west-3', 'eu-central-1', 'eu-south-1', 'eu-south-2'].map(
          (r) => `arn:aws:bedrock:${r}::foundation-model/amazon.nova-lite-v1:0`,
        ),
      ],
    }),
  )
  f.addToRolePolicy(new iam.PolicyStatement({ actions: ['bedrock:ApplyGuardrail'], resources: [guardrail.attrGuardrailArn] }))
}

/** Daily question counters, the ceiling on what public questions can spend. */
const askLimits = new dynamodb.Table(pipeline, 'AskLimits', {
  partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
  billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
  timeToLiveAttribute: 'ttl',
  removalPolicy: RemovalPolicy.DESTROY,
})
askLimits.grant(fn.ask, 'dynamodb:UpdateItem', 'dynamodb:GetItem')
// The same table holds which release was taken out of use: the Evaluator writes it, Ask reads it.
askLimits.grant(fn.evaluator, 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:DeleteItem')
setEnv(['ask', 'evaluator'], { LIMITS_TABLE: askLimits.tableName })

/** What the Ask function writes to its log as Embedded Metric Format, drawn and watched. */
const askMetric = (metricName: string, statistic = 'Sum') =>
  new cloudwatch.Metric({ namespace: 'RecallCheck', metricName, statistic, period: Duration.minutes(5), label: `${metricName} ${statistic}` })
new cloudwatch.Dashboard(pipeline, 'AskDashboard', {
  widgets: [
    [
      new cloudwatch.GraphWidget({ title: 'Questions', left: [askMetric('AskLatency', 'SampleCount')], width: 8 }),
      new cloudwatch.GraphWidget({ title: 'Latency (ms)', left: [askMetric('AskLatency', 'p50'), askMetric('AskLatency', 'p95')], width: 8 }),
      new cloudwatch.GraphWidget({ title: 'Tokens', left: [askMetric('InputTokens'), askMetric('OutputTokens')], width: 8 }),
    ],
    [
      new cloudwatch.GraphWidget({ title: 'Sentences removed by the answer check', left: [askMetric('SentencesDropped')], width: 8 }),
      new cloudwatch.GraphWidget({ title: 'Reader feedback', left: [askMetric('FeedbackUp'), askMetric('FeedbackDown')], width: 8 }),
      new cloudwatch.GraphWidget({ title: 'Function errors', left: [fn.ask.metricErrors(), fn.indexer.metricErrors()], width: 8 }),
    ],
    [
      new cloudwatch.GraphWidget({ title: 'Nightly evaluation (share of golden questions)', left: [askMetric('AnswersRight', 'Average'), askMetric('AnswersWrong', 'Average')], width: 12 }),
      new cloudwatch.GraphWidget({ title: 'Rollbacks, and nights when nothing passed', left: [askMetric('ReleaseRolledBack'), askMetric('NoReleasePasses')], width: 12 }),
    ],
  ],
})
// `make alarm-email` subscribes an address, so none is written in the repository.
const alarmTopic = new sns.Topic(pipeline, 'AlarmTopic', { topicName: 'recallcheck-alarms' })
const errors = (f: lambda.IFunction) => f.metricErrors({ period: Duration.minutes(5) })
for (const { id, metric, threshold, says, clears } of [
  { id: 'AskErrors', metric: errors(fn.ask), threshold: 1, says: 'The Ask page failed at least once in five minutes.', clears: true },
  { id: 'IndexerErrors', metric: errors(fn.indexer), threshold: 1, says: 'A recall notice could not be indexed for the Ask page.', clears: true },
  { id: 'AskSlow', metric: askMetric('AskLatency', 'p95'), threshold: 10_000, says: 'One answer in twenty took 10 seconds or more.', clears: true },
  { id: 'EvaluatorErrors', metric: errors(fn.evaluator), threshold: 1, says: 'The nightly evaluation of the Ask page could not finish.', clears: true },
  // The nightly re-run makes the Matcher read the database every day, so a paused or unreachable database shows here.
  { id: 'MatcherErrors', metric: errors(fn.matcher), threshold: 1, says: 'The Matcher failed: check that the Gen 3 database answers and is not paused (aws amplifygen3 app get --app recallcheck).', clears: true },
  // No all-clear email for these two: the metric goes quiet after five minutes, which does not mean it is put right.
  {
    id: 'AnswersRolledBack',
    metric: askMetric('ReleaseRolledBack'),
    threshold: 1,
    says: 'The current prompt and model failed the evaluation, so the Ask page went back to the previous ones. Fix and deploy a new release, or run make restore.',
    clears: false,
  },
  {
    id: 'AnswersBelowStandard',
    metric: askMetric('NoReleasePasses'),
    threshold: 1,
    says: 'No prompt and model pass the evaluation. Nothing was changed: read the Evaluator log and decide.',
    clears: false,
  },
]) {
  const alarm = new cloudwatch.Alarm(pipeline, id, {
    alarmDescription: says,
    metric,
    threshold,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  })
  alarm.addAlarmAction(new SnsAction(alarmTopic))
  if (clears) alarm.addOkAction(new SnsAction(alarmTopic))
}

// ---------------------------------------------------------------- Tracing (AWS X-Ray)
// Lambda, and the events between the agents, join one trace; shared/trace.ts adds the steps inside a function.
// AppSync's own tracing stays off: it records each visitor's IP address, which RecallCheck keeps only as a hash.
for (const name of Object.keys(fn) as FnName[]) {
  backend[name].resources.cfnResources.cfnFunction.tracingConfig = { mode: 'Active' }
  fn[name].addToRolePolicy(new iam.PolicyStatement({ actions: ['xray:PutTraceSegments', 'xray:PutTelemetryRecords'], resources: ['*'] }))
}

const publicUrl = fn.publicApi.addFunctionUrl({
  authType: lambda.FunctionUrlAuthType.NONE,
  cors: { allowedOrigins: ['*'], allowedMethods: [lambda.HttpMethod.GET], maxAge: Duration.hours(1) },
})

backend.addOutput({
  custom: {
    publicApiUrl: publicUrl.url,
    guardrailId: guardrail.attrGuardrailId,
    guardrailVersion: guardrailVersion.attrVersion,
    signingKeyId: signingKey.keyId,
    markets: ['US', 'CA', 'EU'],
  },
})
