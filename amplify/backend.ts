import { defineBackend } from '@aws-amplify/backend'
import { Duration, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib'
import * as bedrock from 'aws-cdk-lib/aws-bedrock'
import * as budgets from 'aws-cdk-lib/aws-budgets'
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb'
import * as events from 'aws-cdk-lib/aws-events'
import * as targets from 'aws-cdk-lib/aws-events-targets'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as kms from 'aws-cdk-lib/aws-kms'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as sqs from 'aws-cdk-lib/aws-sqs'
import { auth } from './auth/resource'
import { data } from './data/resource'
import { checker } from './functions/checker/resource'
import { matcher } from './functions/matcher/resource'
import { publicApi } from './functions/public-api/resource'
import { recall } from './functions/recall/resource'
import { signer } from './functions/signer/resource'
import { watcherUs } from './functions/watcher/resource'
import { writer } from './functions/writer/resource'

const backend = defineBackend({ auth, data, watcherUs, matcher, checker, signer, writer, recall, publicApi })

Tags.of(backend.stack).add('project', 'recallcheck')

// ---------------------------------------------------------------- Auth hardening
const { cfnIdentityPool, cfnUserPool } = backend.auth.resources.cfnResources
cfnIdentityPool.allowUnauthenticatedIdentities = false // public pages use the public API, not guest identities
cfnUserPool.policies = {
  passwordPolicy: { minimumLength: 12, requireLowercase: true, requireUppercase: true, requireNumbers: true, requireSymbols: false },
}

// ---------------------------------------------------------------- Data: recovery
for (const table of Object.values(backend.data.resources.cfnResources.amplifyDynamoDbTables)) {
  table.pointInTimeRecoveryEnabled = true
}
const medicineTable = backend.data.resources.tables['Medicine']!

// ---------------------------------------------------------------- Pipeline resources
// They live in the functions' own stack: the bus's rules point at the functions and the functions
// point at the bus, which across two stacks would be a circular dependency.
const fn = {
  watcherUs: backend.watcherUs.resources.lambda,
  matcher: backend.matcher.resources.lambda,
  checker: backend.checker.resources.lambda,
  signer: backend.signer.resources.lambda,
  writer: backend.writer.resources.lambda,
  recall: backend.recall.resources.lambda,
  publicApi: backend.publicApi.resources.lambda,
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
route('MatchHypothesis.v1', fn.checker)
route('CheckedMatch.v1', fn.signer)
route('AlertSigned.v1', fn.writer)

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
// The address comes from the deploying shell or the Amplify console, never from the repository.
const alertEmail = process.env.BUDGET_ALERT_EMAIL
if (alertEmail) {
  const budgetStack = backend.createStack('Budget')
  new budgets.CfnBudget(budgetStack, 'BedrockBudget', {
    budget: {
      budgetName: `recallcheck-bedrock-${budgetStack.stackName.slice(-8)}`,
      budgetType: 'COST',
      timeUnit: 'MONTHLY',
      budgetLimit: { amount: 5, unit: 'USD' },
      costFilters: { Service: ['Amazon Bedrock'] },
    },
    notificationsWithSubscribers: [50, 90, 100].map((threshold) => ({
      notification: { notificationType: threshold === 100 ? 'FORECASTED' : 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold, thresholdType: 'PERCENTAGE' },
      subscribers: [{ subscriptionType: 'EMAIL', address: alertEmail }],
    })),
  })
}

// ---------------------------------------------------------------- Wiring and least privilege
type FnName = keyof typeof fn
// addEnvironment lives on Amplify's function objects; the CDK IFunction type does not expose it.
const setEnv = (names: FnName[], vars: Record<string, string>) => {
  for (const n of names) for (const [key, value] of Object.entries(vars)) backend[n].addEnvironment(key, value)
}

setEnv(Object.keys(fn) as FnName[], { EVENT_BUS_NAME: bus.eventBusName, NOTICE_BUCKET: noticeBucket.bucketName })
for (const f of [fn.watcherUs, fn.matcher, fn.checker, fn.signer, fn.recall]) bus.grantPutEventsTo(f)

noticeBucket.grantPut(fn.watcherUs)
noticeBucket.grantRead(fn.watcherUs) // the conditional put needs to see an existing object
for (const f of [fn.matcher, fn.checker, fn.signer, fn.writer, fn.recall, fn.publicApi]) noticeBucket.grantRead(f)

setEnv(['matcher', 'checker'], { MEDICINE_TABLE: medicineTable.tableName })
for (const f of [fn.matcher, fn.checker]) medicineTable.grantReadData(f)

setEnv(['signer', 'publicApi'], { RECEIPTS_TABLE: receipts.tableName, SIGNING_KEY_ID: signingKey.keyId })
receipts.grantWriteData(fn.signer)
receipts.grantReadData(fn.publicApi)
signingKey.grant(fn.signer, 'kms:Sign')
signingKey.grant(fn.publicApi, 'kms:GetPublicKey')

const region = Stack.of(pipeline).region
const account = Stack.of(pipeline).account
setEnv(['watcherUs', 'matcher', 'checker', 'writer'], {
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
        `arn:aws:bedrock:${region}:${account}:inference-profile/eu.anthropic.claude-haiku-*`,
        // EU cross-Region profiles route to these Regions' foundation models (aws bedrock list-inference-profiles).
        ...['eu-north-1', 'eu-west-1', 'eu-west-3', 'eu-central-1', 'eu-south-1', 'eu-south-2'].map(
          (r) => `arn:aws:bedrock:${r}::foundation-model/*`,
        ),
      ],
    }),
  )
  f.addToRolePolicy(new iam.PolicyStatement({ actions: ['bedrock:ApplyGuardrail'], resources: [guardrail.attrGuardrailArn] }))
}

const publicUrl = fn.publicApi.addFunctionUrl({
  authType: lambda.FunctionUrlAuthType.NONE,
  cors: { allowedOrigins: ['*'], allowedMethods: [lambda.HttpMethod.GET], maxAge: Duration.hours(1) },
})

backend.addOutput({
  custom: {
    publicApiUrl: publicUrl.url,
    signingKeyId: signingKey.keyId,
    markets: ['US'],
  },
})
