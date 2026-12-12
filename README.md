# RecallCheck

Medicine recall alerts for patients, caregivers and small pharmacies. Save the medicines you or a family member take, by the code on the box and the lot number. When one of them is recalled, RecallCheck sends a plain-language alert that links to the official notice, tells you to speak to your pharmacist, and carries a signature anyone can check in a browser.

**Every household, person and saved medicine in this repository is synthetic.** Recall notices are real public records from the regulators. RecallCheck does not give medical advice.

Built for the AWS Builder Center hackathon "Amplify Your Ideas" (7 December 2026 to 15 January 2027), category `#social-good`.

## At a glance

| | |
| --- | --- |
| Problem | Medicine recalls are published as regulator records written for the trade: NDC codes, lot numbers, recall classes. A family looking after an older parent has no practical way to know that the bottle in the cupboard is one of them. Pharmacies with no recall software check by hand. |
| What RecallCheck does | Watches the regulator feeds, matches each new recall against the codes and lots people have saved, has a second model check the match, signs a public receipt with a key held in AWS KMS, and writes a short alert in plain language that code has checked word by word against the notice. |
| Shape | AWS Amplify Gen 2 backend in TypeScript; six agents, one Lambda each, passing typed events on an Amazon EventBridge bus; notices archived in S3 by their SHA-256 hash; a Vue 3 web app on Amplify Hosting. |
| AI | Amazon Bedrock, behind a Bedrock Guardrail, with a token cap on every call. The Checker uses Claude Sonnet 4.6 and the Writer uses Amazon Nova Lite. The Watcher and Matcher use no model at all: matching is done in code. |
| Trust | Each alert has a public receipt signed with ECDSA P-256 in KMS. The receipt names the notice and the product, never the household. `/verify/{hash}` checks it in the browser with WebCrypto. |
| Proof | 30 backend tests, 16 of them named with an edge-case ID; a 20-pair golden set of real recalls, scored by `npm run eval`. Every screenshot below is produced by a script anyone can rerun (`bash scripts/readme-shots.sh`). |

**Status, 12 December 2026.** Day 1 of a three-day build. The backend and the six agents are written and tested offline; nothing is deployed yet and the web app is still the starter template. [What is built](#how-this-was-built) and [what is not](#not-built-yet) are listed separately below, without overlap.

## The story: one real recall

On 16 November 2026 Breckenridge Pharmaceutical began recalling one lot of **propranolol hydrochloride 60 mg extended-release capsules**, a beta blocker taken daily for blood pressure, angina and migraine prevention. The FDA classed it as a Class II recall on 2 December 2026 (enforcement report D-0194-2027). The reason: metal contamination identified as austenitic stainless steel. One lot, PK25110035, in 100-count bottles, NDC 51991-817-01, distributed nationwide.

The notice is precise. It names one package code and one lot, and it mentions related strengths and pack sizes in the same product family that are *not* recalled. A person checking by name alone ("I take propranolol") would worry about all of them. A person checking by hand would need to know that `51991-0817-01` on a pharmacy label and `51991-817-01` in the notice are the same code.

RecallCheck uses this recall, saved exactly as the FDA published it in `amplify/functions/shared/__fixtures__/openfda-D-0194-2027.json`, as the test case everything is built around.

## Platforms and what RecallCheck builds on each

| Platform | What RecallCheck builds there | Why this one |
| --- | --- | --- |
| AWS Amplify Gen 2 | The whole backend as TypeScript in `amplify/`: Auth, Data, Functions, and custom CDK for everything else. Hosting for the Vue app. | The hackathon asks for an Amplify front end on the free tier. Gen 2 also gives scheduled functions and custom CDK, which the agent pipeline needs; Gen 3's free plan has neither. |
| Amazon Cognito | Email sign-in, optional authenticator-app MFA, email-only account recovery, a 12-character password policy, no guest identities. | Amplify Auth is Cognito; owner rules in the data model come from the signed-in identity. |
| AWS AppSync and DynamoDB | `Household`, `Medicine`, `Alert` and `CaregiverConsent`, with owner and caregiver rules and point-in-time recovery on every table. | Live subscriptions push a new alert to the open app without polling. |
| Amazon EventBridge | One bus, four routes (`RecallNotice.v1`, `MatchHypothesis.v1`, `CheckedMatch.v1`, `AlertSigned.v1`), four retries, then a dead-letter queue kept for 14 days. | Agents never call each other, so any one can fail, retry or be replaced without touching the rest. |
| Amazon S3 | The notice archive: versioned, private, S3-managed encryption, TLS only, retained on stack deletion. | The evidence behind every alert must outlive any one deployment. |
| AWS KMS | An ECC_NIST_P256 key for signing receipts. Only the Signer may sign; only the public API may read the public key. | The private key never leaves KMS, so no code path can leak it. |
| Amazon Bedrock | Claude Sonnet 4.6 (Checker) and Amazon Nova Lite (Writer) through EU cross-Region inference profiles from Stockholm, every call through a Guardrail. | Two model families from one account, one bill and one Guardrail. |
| openFDA | The drug enforcement API, read hourly by the Watcher. | The FDA's own structured recall data, free and public. |
| LangChain, LangGraph, LangSmith | `ChatBedrockConverse` for every model call; LangGraph for the Writer's draft, check and redraft loop. LangSmith tracing with identifiers masked is planned, not yet configured. | The Writer is a loop with a decision in the middle, which is exactly what a graph expresses. |
| GitHub | The repository, pull requests into `develop`, releases into `main`. | The hackathon requires a public repository under an open-source licence. |

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/00-architecture/architecture-dark.png">
  <img alt="RecallCheck on AWS in eu-north-1 (Stockholm). A person reaches the Vue app on Amplify Hosting, signs in with Cognito and reads data through AppSync and DynamoDB. openFDA feeds the hourly Watcher; Watcher, Matcher, Checker, Signer and Writer Lambdas pass events on an EventBridge bus. The Watcher archives notices in S3, the nightly Recall replays them, the Checker calls Claude Sonnet 4.6 and the Writer Nova Lite on Bedrock, the Signer signs with KMS and writes receipts to DynamoDB and alerts through AppSync. Anyone can verify a receipt through the public API, which reads the receipts table and the public key." src=".github/readme/00-architecture/architecture.png">
</picture>

Drawn with the stack-diagram skill from `.github/readme/00-architecture/architecture.src.html`, using AWS Architecture Icons.

Events carry identifiers and hashes only: a notice hash, a medicine ID, a household ID, a verdict. No notice text and nothing about a person travels on the bus. An agent that needs the notice reads it from the archive by its hash.

The pipeline's resources (bus, archive, receipts table, signing key) live in the same CloudFormation stack as the functions. The bus's rules point at the functions and the functions point at the bus; across two stacks that would be a circular dependency.

### One recall, end to end

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/00-end-to-end/end-to-end-dark.png">
  <img alt="One recall, end to end, in eu-north-1. 1: openFDA sends an enforcement record to the Watcher. 2: the Watcher archives it in Amazon S3 under its SHA-256. 3: it emits RecallNotice to the Matcher, which 4 checks product code and lot against saved packs in DynamoDB and 5 emits a hypothesis to the Checker, which 6 asks Claude Sonnet 4.6 on Amazon Bedrock for a second opinion and 7 passes the checked match to the Signer. The Signer 8 signs with AWS KMS, 9 writes the receipt to DynamoDB, 10 creates the alert in AWS AppSync and 11 hands off to the Writer, which 12 drafts and checks the message with Nova Lite and 13 writes it to the alert. 14: the person sees the live alert in the Vue app on Amplify Hosting, and 15 verifies it in the browser through the public API, which reads the receipt and the public key." src=".github/readme/00-end-to-end/end-to-end.png">
</picture>

Code decides the match (steps 3 to 5); the models only flag (6) and write (12); every alert carries a receipt that anyone can verify without trusting the server (15). The Checker never changes a match: if it disagrees, the Signer holds the alert for review.

### The agents

| Agent | Runs | Model | Reads | Emits or writes | What keeps it safe |
| --- | --- | --- | --- | --- | --- |
| Watcher | Every hour | None | openFDA enforcement records | Archives each notice once by hash; `RecallNotice.v1` for new ones | A 404 with "No matches found" means zero recalls, not an outage. Logs counts only. |
| Matcher | On `RecallNotice.v1` | None | The notice; saved medicines' market, code system, product code and lot | `MatchHypothesis.v1` with a verdict and the rule that produced it | Rules in a fixed order: market first, a saved lot the notice does not list rules a medicine out, related strengths never match alone. |
| Checker | On `MatchHypothesis.v1` | Claude Sonnet 4.6 | Public notice text, the saved code and lot; the typed name only when there is no code | `CheckedMatch.v1` with agree, disagree or unsure and a reason | It can only flag. A disagreement holds the message for a person; a model outage records `not_run` and the pipeline carries on. |
| Signer | On `CheckedMatch.v1` | None | The match and the notice | A signed public receipt (write once) and the private `Alert` row; `AlertSigned.v1` | The alert ID is derived from the pair, so retries and re-runs collapse into one alert. AppSync refuses a second create with the same ID. |
| Writer | On `AlertSigned.v1` | Amazon Nova Lite | Public notice text only | The alert's message | Code checks every claim against the notice. After three failed drafts, a fixed alert built from the notice's own words is used instead. |
| Recall | Every night at 03:00 UTC | None | Notices archived in the last 30 days | `RecallNotice.v1` again, marked as not new | The Signer skips pairs that already have an alert, so only medicines saved since then produce alerts. |
| Public API | On request | None | Receipts, archived notices, the public key | `GET /receipts/{hash}`, `GET /notices/{hash}`, `GET /.well-known/jwks.json` | GET only, public data only, cached. |

The Watcher's Nova Micro and the Matcher's Nova Pro (for names written without a code) are configured in `amplify/functions/shared/bedrock.ts` but not called yet. Today a name-only medicine becomes a `name_candidate` that the Checker reviews and a person confirms.

### Data and who can see it

| Model | Holds | Owner | Caregivers named on it | Pipeline functions |
| --- | --- | --- | --- | --- |
| `Household` | An optional nickname ("Mum"), market, caregiver list, email preference | Everything | Read | None |
| `Medicine` | Market, code system, product code, lot, optional typed name | Everything | Read and update | The Matcher and Checker read the code, lot and market fields only |
| `Alert` | Notice hash, receipt hash, verdict, the Checker's stance and reason, the message and its status | Read, update, delete | Read | The Signer and Writer create and update alerts |
| `CaregiverConsent` | Which caregiver may see which household, when granted, when revoked | Everything | Read and delete (a caregiver can leave) | None |

Notices and receipts are public and are not stored in AppSync. Nobody can read another household's rows.

### Where it runs

Everything runs in **eu-north-1 (Stockholm)**, and Bedrock calls use EU cross-Region inference profiles, which stay inside EU Regions. The AWS account belongs to an AWS Organization whose service control policy allows that Region only. For a real US launch, US households' data would live in a US Region. This demo stores only synthetic users, so the US market's demo data sits in the EU, and the decision is recorded rather than hidden.

## Privacy in layers

```mermaid
flowchart TB
  person["A person saves a medicine:<br/>product code, lot, optional nickname"]
  l1["Layer 1: opaque IDs<br/>the pipeline sees householdId and medicineId, never a name or email"]
  l2["Layer 2: field allow-list<br/>agents read code, lot and market; events carry IDs and hashes only"]
  l3["Layer 3: Bedrock Guardrail<br/>names masked; email, phone, address, SSN, health numbers blocked;<br/>treatment advice denied"]
  l4["Layer 4: code claim checks<br/>no stop-taking advice, no invented dates, numbers or certainty"]
  receipt["Public receipt<br/>notice, product code, verdict, signature;<br/>no household, medicine or person"]
  person --> l1 --> l2 --> l3 --> l4 --> receipt
```

The Bedrock Guardrail (`amplify/backend.ts`) is pinned to a version and attached to every model call through `amplify/functions/shared/bedrock.ts`; a missing Guardrail is a configuration error, never a reason to call without one. It:

- masks names and ages, and blocks email addresses, phone numbers, postal addresses, US Social Security numbers and Canadian health numbers, in both directions;
- denies one topic, `TreatmentAdvice`: telling a person to stop, start, change or double a medicine or its dose;
- filters hate, insults, sexual content, violence and misconduct at high strength.

## Signed receipts, in plain language

A receipt is a small public record of one alert: which notice (by hash and recall number), which product code, whether the saved lot was listed, which rule matched, what the Checker thought, and when. It deliberately has no household, no medicine ID and no person, so publishing it reveals nothing about who received the alert. A random `alertRef` makes two households' receipts for the same recall different.

The Signer turns the receipt into canonical JSON (keys sorted, so the same receipt always produces the same bytes), hashes it with SHA-256, and asks KMS to sign it with the ECDSA P-256 key. KMS returns the signature in DER form; the Signer converts it to the 64-byte `r||s` form that browsers and JSON Web Signatures use. The hash is the receipt's address: `/verify/{hash}`.

Anyone can then fetch the receipt and the public key (`/.well-known/jwks.json`) and check the signature with the browser's own WebCrypto. If one field of the receipt changes, the check fails. The analogy is a wax seal: anyone can see it is intact, and only the holder of the signet ring could have made it.

## Why each technology

| Choice | Why, in one breath |
| --- | --- |
| Matching in code, not with a model | A product code and a lot number either match or they do not. Code is exact, free, instant and testable; a model is kept for the one case code cannot settle, a medicine saved by name only. |
| A second model from a different family | The Checker is Claude, the Writer is Nova. Two families are less likely to share a blind spot, and the Checker can only flag, never change a match. |
| Model drafts, code decides | The Writer's model writes for readability; deterministic checks decide what is published. An alert that says "stop taking", invents a date or raises "may" to "must" is never sent. |
| EventBridge with versioned detail types | Agents are independent; a breaking change adds `.v2` instead of editing `.v1`, so an old consumer never misreads a new event. |
| Content addressing (SHA-256) | A notice seen twice is stored once; a receipt's address proves its content. Idempotency falls out of the data, not out of locks. |
| KMS for signing | The private key cannot be exported, so even the code that signs cannot leak it. |
| One Lambda per agent | Each agent has its own permissions (only the Signer may sign, only four agents may call Bedrock), its own timeout and its own logs. |
| Amplify Gen 2 over Gen 3 | Gen 2 supports scheduled functions and custom CDK on the free tier; the Watcher and the nightly Recall need both. |

## Testing

| Command | What it proves |
| --- | --- |
| `make test-all` | Lint, type checks, every test, the edge-case table and the evaluation, exactly as CI runs them on every pull request (`.github/workflows/ci.yml`, after a guards job: forbidden files, no AI attribution in commit messages, gitleaks). `make help` lists every command. |
| `npm run test:backend` | 30 tests of the domain code: NDC parsing, notice parsing and hashing, every matcher rule, every claim check, the Writer graph's redraft and fallback, and receipt signatures verified with WebCrypto. |
| `npm run eval` | The golden set: 20 real recall and medicine pairs with the answers written before any run, scored against `evals/thresholds.json`. Exits non-zero below a threshold. |
| `npx tsx scripts/pipeline-demo.ts notice\|match\|write\|sign` | The real pipeline code run offline against recall D-0194-2027 and seven synthetic saved medicines, one stage at a time. No AWS account and no model needed. |
| `bash scripts/readme-shots.sh` | Reruns every command behind the screenshots in this README and redraws the images. |

### Edge cases with a test

| ID | Case | Handling |
| --- | --- | --- |
| EC-MATCH-001 | A different strength from the same product family | No alert: related products never match on their own |
| EC-MATCH-002 | A saved lot the notice does not list | No alert |
| EC-MATCH-003 | The product matches but no lot was saved | `check_lot`: the alert asks the person to check the box |
| EC-MATCH-004 | The medicine is saved in another market | No alert |
| EC-MATCH-005 | A lot typed with different spacing or case | Matches after normalising |
| EC-MATCH-006 | Two medicines that share only a salt word ("hydrochloride") | Not treated as the same medicine |
| EC-MATCH-007 | A notice lists lots per pack as "a) ... ; b) ..." under one Lot label | Every lot is read, not only the first |
| EC-MATCH-008 | A medicine saved by name with a strength the notice does not list | No alert |
| EC-WRITE-001 | A draft tells someone to stop taking a medicine | Refused |
| EC-WRITE-002 | A draft contains a date the notice does not | Refused |
| EC-WRITE-003 | A draft states certainty the notice does not | Refused |
| EC-WRITE-004 | A draft has a leftover placeholder | Refused |
| EC-WRITE-005 | A draft lacks "speak to your pharmacist" | Refused |
| EC-WRITE-006 | A draft names a strength or lot the notice does not | Refused |
| EC-WRITE-007 | A draft fails | Redrafted with the broken rules named |
| EC-WRITE-008 | Three drafts fail | The fixed alert, built from the notice's own words, is used |

## Evaluation

The golden set (`evals/golden-v1.json`) holds 20 pairs of a real FDA recall and a synthetic saved medicine, drawn from seven recalls published between September and December 2026. Each answer (`alert`, `check` or `none`) and the reason for it were written from the notice's own text before anything was scored, and the thresholds (`evals/thresholds.json`) were set before the first run: no missed alerts, at most 20% false alarms, at least 80% of labels right.

| Design | Missed alerts | False alarms | Labels right | Run |
| --- | --- | --- | --- | --- |
| Matcher alone, first run | 2 of 12 | 2 of 8 (25%) | 80% | 12 December 2026 |
| Matcher alone, after the two fixes below | 0 of 12 | 0 of 8 | 95% (19 of 20) | 12 December 2026 |
| Matcher with Checker | not run yet: needs Amazon Bedrock after the first deploy | | | |

The first run found two real faults. The olmesartan recall D-0077-2027 lists its lots per pack as "Lot #: a) 12251163A ...; b) 12251163B", and the parser read only the first, so a person holding the recalled 90-count bottle would have had no alert (fixed, EC-MATCH-007). Two medicines saved by name with a strength the notice does not list ("propranolol 10 mg" against a 60 mg recall) were flagged (fixed, EC-MATCH-008). The one remaining miss, G08, is a 30-count bottle saved with the 90-count bottle's lot: the Matcher alerts where a person should check, because it pools the lots of every pack in a notice. It errs on the safe side and is recorded as a known gap.

The Matcher is deterministic, so one run is enough; the five runs per design apply to the Checker, whose model can answer differently each time.

## Hackathon requirements

| Requirement | Status on 12 December 2026 |
| --- | --- |
| Web app with an AWS Amplify front end, on the free tier | Backend written in Amplify Gen 2; the Vue app is still the starter template; not deployed |
| Live at a public URL during judging | Not yet |
| AWS Agent Toolkit with the Amplify skill, with proof | The `aws-amplify` skill is available to the coding agent; proof screenshots not yet taken |
| Public GitHub repository, open-source licence, README | MIT licence and this README; the repository is still private |
| Demo video under three minutes | Not yet |
| Builder Center article of at least 500 words | Not yet; the story above is its opening |
| One category tag | `#social-good` |

## Repository layout

```
amplify/
  backend.ts              defineBackend, plus custom CDK: bus, archive, receipts, KMS key, Guardrail, budget alarm, grants
  auth/resource.ts        Cognito: email sign-in, optional TOTP MFA
  data/resource.ts        Household, Medicine, Alert, CaregiverConsent and their rules
  functions/
    shared/               notice and NDC parsing, matching, claim checks, receipts, events, archive, Bedrock
      feeds/openfda.ts    openFDA enforcement records to RecallNotice
      __fixtures__/       two real openFDA recalls, stored as published
    watcher/ matcher/ checker/ signer/ writer/ recall/ public-api/
                          one Lambda each: resource.ts (Amplify definition) and handler.ts
scripts/
  pipeline-demo.ts        the pipeline run offline against a real recall
  readme-shots.sh         regenerates every README screenshot
  render-diagram.mjs      screenshots a built diagram in light and dark themes
.github/readme/00-architecture/architecture.src.html  diagram source (icons fetched at build time, never committed)
  terminal-shot.py        renders a terminal transcript as an image
  check-forbidden-files.sh  pre-commit guard
src/                      Vue 3 app (starter template today)
.github/readme/           README screenshots, one folder per section
```

## Running it

```bash
npm install
npm run test:backend                          # the 30 backend tests
npm run eval                                  # the golden set against its thresholds
npx tsx scripts/pipeline-demo.ts match        # the Matcher against a real recall, offline
npx ampx sandbox --profile recallcheck        # deploys a personal cloud sandbox (needs AWS sign-in)
npm run dev                                   # the web app
```

The budget alarm is created only when `BUDGET_ALERT_EMAIL` is set in the deploying shell; the address never lives in the repository.

## How this was built

Each step adds its screenshots under `.github/readme/<section>/`. Every terminal image is drawn from a live command by `scripts/readme-shots.sh`, so it can be regenerated and checked. Open the steps you want to read.

<details>
<summary><strong>01. Repository, guards and history</strong>: pre-commit, the commit message policy, Conventional Commits, pull request 1</summary>

The repository started from the Vue 3 and Amplify Gen 2 templates. Two guards run on every commit. The forbidden-files guard refuses any tracked file that should be ignored or that could hold a secret (`amplify_outputs.json`, `.env` files, keys). The commit message policy refuses any line that credits an AI tool as an author, so the history lists its owner only.

![pre-commit run on every file: the forbidden-files guard passes](.github/readme/01-repo/01-pre-commit.jpg)

![The commit-msg hook shown a message with a Co-Authored-By line for Claude: it names the line and refuses the commit](.github/readme/01-repo/02-commit-policy-refuses.jpg)

The work is committed in small Conventional Commits, one per piece of the pipeline, on a `feat/` branch, and reaches `develop` only through a pull request.

![git history of feat/02-domain-core: the scaffold, the agents' dependencies, the domain core, then one commit each for the shared helpers, Watcher and Matcher, Checker and Signer, Writer, Recall and the public API, and the backend wiring](.github/readme/01-repo/03-git-history.jpg)

![Pull request 1 read from the GitHub API: feat/02-domain-core into develop, a draft, 8 commits across 42 files](.github/readme/01-repo/04-pull-request.jpg)

The pull request is a draft on purpose: it lists what the section still needs before it meets the definition of done (call cards, golden set, CI, section documents).

</details>

<details>
<summary><strong>02. Backend foundation</strong>: Cognito, the data model, the bus, the archive, KMS, the Guardrail and the budget alarm</summary>

Everything is defined in TypeScript in `amplify/`. Amplify's own definitions cover Auth (`defineAuth`), Data (`defineData`) and the seven functions (`defineFunction`). Everything Amplify does not offer is custom CDK in `amplify/backend.ts`: the EventBridge bus and its four routes with a dead-letter queue, the versioned S3 notice archive, the receipts table, the KMS P-256 signing key, the Bedrock Guardrail and its pinned version, and an AWS Budgets alarm on Bedrock spend at 5 US dollars a month, warning at 50% and 90% actual and 100% forecast.

Least privilege is wired per function. Only the Watcher may write to the archive. Only five functions may publish to the bus. Only the Matcher and Checker may read the medicines table. Only the Signer may sign, and only the public API may read the public key. Only the Watcher, Matcher, Checker and Writer may call Bedrock, and then only the Nova and Claude Sonnet 4.6 inference profiles and `ApplyGuardrail` on this Guardrail.

One fix along the way: Amplify exposes each function's Lambda as the CDK `IFunction` type, which has no `addEnvironment`. Environment variables are therefore set through Amplify's own function objects (`backend.<name>.addEnvironment`), while grants still go to the Lambda.

No screenshots yet: the backend is not deployed. The stacks, the Guardrail and the budget alarm will be photographed in the AWS console after the first sandbox deploy.

</details>

<details>
<summary><strong>03. Watcher</strong>: openFDA records parsed, hashed and archived once</summary>

The Watcher reads the openFDA drug enforcement API every hour. Each record is turned into a `RecallNotice`: the recalled product codes, the related products that are *not* recalled, the lots, the active ingredients, the class and status. The record is hashed as canonical JSON, so the same record always gets the same hash whatever order its keys arrive in. The hash is the archive key: `source/{hash}.json` holds the regulator's record byte for byte, `notice/{hash}.json` the parsed notice, and a notice seen twice is stored once.

![The Watcher's parse of D-0194-2027: Breckenridge, propranolol hydrochloride, Class II, ongoing, recalled NDC 51991-817-01, related strengths kept separate, lot PK25110035, the notice hash, and the same hash when the keys are reversed](.github/readme/03-watcher/01-notice-parsed.jpg)

</details>

<details>
<summary><strong>04. Matcher</strong>: product code and lot first, no model</summary>

NDC codes are written in three 10-digit shapes (4-4-2, 5-3-2, 5-4-1) and an 11-digit billing form. The Matcher pads every shape to the same 11 digits and compares the product part, so `51991-0817-01` on a pharmacy label matches `51991-817-01` in the notice. A bare 10-digit code with no dashes is refused because its shape is ambiguous. Lots are compared after removing spaces and case.

![The Matcher against seven synthetic medicines: two matches (one typed loosely), one check_lot because no lot was saved, no alert for another strength, an unlisted lot or a Canadian medicine, and one name_candidate for a medicine saved by name only](.github/readme/04-matcher/01-match-verdicts.jpg)

![All 30 backend tests passing, with the EC-MATCH and EC-WRITE edge-case IDs in their names](.github/readme/04-matcher/02-backend-tests.jpg)

</details>

<details>
<summary><strong>05. Checker and Signer</strong>: a second opinion that can only flag, and a receipt anyone can verify</summary>

The Checker asks Claude Sonnet 4.6, through the Guardrail and with a 300-token cap, whether it agrees with the match, using structured output (`agree`, `disagree` or `unsure`, with a reason). It sees public notice text, the saved code and lot, and the typed name only when there is no code. Whatever it says, the match stands: a disagreement holds the alert's message for a person to review, and a model outage records `not_run`.

The Signer derives the alert ID from the (notice, medicine) pair, checks whether that alert already exists, and only then signs. This makes it safe to retry and safe to re-run nightly.

![The receipt for a match on D-0194-2027 hashed, signed as ES256 and verified with WebCrypto; the same receipt with one field changed is refused. A local P-256 key stands in for KMS](.github/readme/05-signer/01-receipt-verified.jpg)

</details>

<details>
<summary><strong>06. Writer</strong>: the model drafts, code decides</summary>

The Writer is a LangGraph graph with three nodes: `write` (Nova Lite, temperature 0.2, 450 tokens), `verify` (code) and `fallback` (code). `verify` checks the draft against the notice and lists every broken rule: telling someone to stop taking or throw away a medicine; a date, number, strength or lot the notice does not contain; words that state a harm as certain when the notice does not; leftover placeholders; a missing "speak to your pharmacist"; more than 900 characters. A failed draft goes back to `write` with the broken rules named. After three failures the graph uses a fixed alert assembled from the notice's own words, which passes by construction.

![Draft 1 tells the reader to stop taking the medicine, says it must be returned by an invented date, raises the notice's wording to certainty, leaves a placeholder and drops the pharmacist line: six refusals. Draft 2 repeats only the notice and passes; it is published after two drafts](.github/readme/06-writer/01-claim-checks.jpg)

In the screenshot the model is replaced by two scripted drafts so the run is repeatable offline; in AWS the drafts come from Nova Lite.

</details>

<details>
<summary><strong>07. Golden set and evaluation</strong>: 20 real recall pairs, answers written first</summary>

Five more recalls were taken from the openFDA enforcement API on 12 December 2026 and stored exactly as published, for variety: a three-drug blood pressure combination in two pack sizes, a single-lot cancer drug, a single-lot cinacalcet, and two metoclopramide recalls from different firms. The 20 answers and the thresholds were written before the first run. The first run failed two thresholds and exposed a parsing bug that would have missed a real recalled bottle; both fixes went into the shared parser and matcher with tests named EC-MATCH-007 and EC-MATCH-008, never into the evaluation.

![The golden set run after the fixes: 20 pairs, one row each, the single remaining miss G08 explained, and all three thresholds passed](.github/readme/07-eval/01-golden-set.jpg)

</details>

<details>
<summary><strong>08. On GitHub</strong>: what a signed-out visitor sees</summary>

Every change reaches `develop` through a pull request, and every pull request runs CI: a guards job (no forbidden or secret files, no AI attribution in commit messages, gitleaks), then lint, type checks, tests, the edge-case table and the evaluation. The first CI run failed at `npm ci` because the lockfile lacked eight nested entries; the fix regenerated it without changing a version, and the second run passed. These pictures are taken by `node scripts/browser-shots.mjs <run-id>` in a signed-out browser, so they show exactly what a judge sees.

![The public repository on GitHub, MIT licence, default branch develop](.github/readme/08-github/01-repository.jpg)

![Every pull request so far: two merged, three open, the CI one showing 2 of 2 checks passed](.github/readme/08-github/02-pull-requests.jpg)

![The checks tab of the CI pull request, green on the lockfile fix commit](.github/readme/08-github/03-pull-request-checks.jpg)

![The CI run: Guards in 7 seconds, then lint, types, tests, edge cases and evaluation in 1 minute 26 seconds, both passed](.github/readme/08-github/04-ci-run.jpg)

</details>

## Not built yet

- The web app: medicine list, live alerts, caregiver view, `/verify/{hash}` and its WebCrypto check in the browser, accessibility, the synthetic data banner.
- Any deployment, so no live URL, AWS console screenshots or measured cost yet.
- The Checker's evaluation (needs Bedrock) and call cards for the Checker and Writer (kept with the private build notes).
- LangSmith tracing with identifiers masked.
- Health Canada, TGA and HPRA feeds and their regions.
- The MCP server on Amazon Bedrock AgentCore Gateway (`check_recalls`, `get_recall_notice`, `verify_alert`, `my_alerts`).
- Email through Amazon SES and push through AWS End User Messaging.
- Caregiver consent screens, export and deletion, the governance documents and ADRs.
- The Flutter app, the demo video and the Builder Center article.

## Branches and releases

`main` holds releases (merge commits only); `develop` is the default branch (squash merges); each piece of work has its own `feat/`, `fix/`, `docs/` or `ci/` branch and a pull request. Commit messages and pull request titles follow Conventional Commits.

## Licence

MIT. See [LICENSE](LICENSE).
