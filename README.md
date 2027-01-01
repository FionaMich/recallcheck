# RecallCheck

Medicine recall alerts for patients, caregivers and small pharmacies, in the United States, Canada and the European Union. Save the medicines you or a family member take, by the code on the box and the lot number. When one of them is recalled, RecallCheck sends a plain-language alert that links to the official notice, tells you to speak to your pharmacist, and carries a signature anyone can check in a browser. Pharmacies get a counter that refuses to dispense a recalled pack and traces where a recalled lot went.

**Live:** https://recallcheck.amplify.app, on AWS Amplify Gen 3.

**Every household, person, saved medicine and pharmacy pack in this repository and on the live site is synthetic.** Recall notices are real public records from the regulators. RecallCheck does not give medical advice.

Built for the AWS Builder Center hackathon "Amplify Your Ideas" (7 December 2026 to 15 January 2027), category `#social-good`.

## Try it in two minutes

No account is needed for any of these.

| Open | What to do | What you should see |
| --- | --- | --- |
| [The home page](https://recallcheck.amplify.app/) | Scroll | The story of one real recall, and how six agents turn it into one alert |
| [A real recall](https://recallcheck.amplify.app/recall/sample) | Press "Try the recalled pack", scan the pack's barcode with your camera, or upload a photo of it | "Your pack is named in this recall", then "Speak to your pharmacist". Change the lot and it says the lot is not listed. |
| [A signed receipt](https://recallcheck.amplify.app/verify/ac30c6746cc7b4ed35901cd98bfc3548b258572a845371473a485c98754fe860) | Wait a second | "Genuine": the signature was checked in your browser against the public key at [`/.well-known/jwks.json`](https://recallcheck.amplify.app/.well-known/jwks.json) |
| [Ask the recalls](https://recallcheck.amplify.app/ask) | Ask "Which capsules had metal contamination?", then "Is lot PK25110035 recalled?" | An answer whose every sentence links to its notice. The second is answered by code, with no model. Ask "Should I stop taking it?" and it sends you to your pharmacist. |
| [Pharmacy mode](https://recallcheck.amplify.app/pharmacy) | Choose Dispense, then "Scan this" on pack SYNTH0001 | "Do not dispense": the lot is recalled. Then switch to Ireland, choose Receive and scan EUSYN9999: "Alert: possible falsified medicine". |
| [Your medicines](https://recallcheck.amplify.app/app) | Create an account and open the link we email you. Two-step sign-in with an authenticator app is at the foot of the page | Add a medicine by its US NDC, its Canadian DIN, or its EU name. A household can be in any of the three markets. |

## At a glance

| | |
| --- | --- |
| Problem | Recalls are published as regulator records written for the trade: NDC or DIN codes, lot numbers, recall classes. A family looking after an older parent has no practical way to know that the bottle in the cupboard is one of them. Small pharmacies check by hand. |
| What RecallCheck does | Watches three regulators' open data, matches each new recall against the codes and lots people have saved, has a second model check the match, signs a public receipt with a key held in AWS KMS, writes a short alert that code has checked word by word against the notice, and emails it. |
| Shape | The website, sign-in and PostgreSQL database on AWS Amplify Gen 3; behind them, thirteen Lambda functions in TypeScript (three Watchers, six more agents, a public API, and the Indexer, Ask and Evaluator functions behind [Ask the recalls](#ask-the-recalls-hybrid-rag)), the agents passing typed events on an Amazon EventBridge bus; notices archived in S3 by their SHA-256 hash; a Vue 3 web app. |
| AI | Amazon Bedrock, behind a Bedrock Guardrail, with a token cap on every call. The Checker uses Claude Opus 4.6 and the Writer uses Amazon Nova Lite. Matching is done in code, not by a model. |
| Trust | Each alert has a public receipt signed with ECDSA P-256 in KMS. The receipt names the notice and the product, never the household. `/verify/{hash}` checks it in the browser with WebCrypto. |
| Proof | 126 tests and 66 edge cases checked by ID, all passing; 8 browser journeys; a 20-pair golden set of real recalls; real packs from published pictures, one of them recalled, read on the live site. Every terminal picture below is a screenshot of a real terminal on the laptop RecallCheck was built on, with the command at the prompt; `make screenshots` takes them all again. |

## The story: one real recall

On 16 November 2026 Breckenridge Pharmaceutical began recalling one lot of **propranolol hydrochloride 60 mg extended-release capsules**, a beta blocker taken daily for blood pressure, angina and migraine prevention. The FDA classed it as a Class II recall on 2 December 2026 (enforcement report D-0194-2027). The reason: metal contamination identified as austenitic stainless steel. One lot, PK25110035, in 100-count bottles, NDC 51991-817-01, distributed nationwide.

The notice is precise. It names one package code and one lot, and it mentions related strengths and pack sizes in the same product family that are *not* recalled. A person checking by name alone ("I take propranolol") would worry about all of them. A person checking by hand would need to know that `51991-0817-01` on a pharmacy label and `51991-817-01` in the notice are the same code.

RecallCheck uses this recall, saved exactly as the FDA published it in `amplify/functions/shared/__fixtures__/openfda-D-0194-2027.json`, as the case everything is built around. It is the recall behind the live [recall page](https://recallcheck.amplify.app/recall/sample) and the sample receipt.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/10-live-site/18-bottle-dark.gif">
  <img width="480" alt="The live recall page's 3D bottle: it drops in, the cap screws on, the label wraps round and a scan line reads it; the callouts point to the product code at the top of the label and the lot number beside the expiry date. When the reader moves to the lot field the camera pushes in on that line, and when the lot is the recalled PK25110035 the bottle shakes and both fields are outlined in burnt orange." src=".github/readme/10-live-site/18-bottle.gif">
</picture>

The recall page shows where each code is printed on a real pack. The bottle turns to the field being typed, then nods when the lot is clear or shakes when it is recalled. With "reduce motion" on, it shows the finished label and does not move.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/10-live-site/20-alert-phone-dark.jpg">
  <img width="720" alt="The recall page's timeline beside a phone. The timeline: 16 November 2026, Breckenridge Pharmaceutical starts the recall; 2 December 2026, the FDA publishes notice D-0194-2027; within the hour, RecallCheck reads it and checks saved packs; now, the firm is still recovering stock. The phone shows a notification, Recall: Propranolol Hydrochloride names one of your packs, above the alert email, which names the firm, the medicine, the strength and lot PK25110035, asks the reader to check the lot and speak to their pharmacist, links to what to do and to the receipt check, and is labelled as a synthetic demo alert." src=".github/readme/10-live-site/20-alert-phone.jpg">
</picture>

The same recall from the firm to a phone. The alert names the pack and the lot, sends the reader to their pharmacist, and carries a link to check that it is genuine. It never tells anyone to stop or change a medicine.

## Three markets, from the regulators' own open data

| Market | Source | Checked | What a notice gives | How a medicine is matched | Terms of reuse |
| --- | --- | --- | --- | --- | --- |
| United States | openFDA drug enforcement API | Every hour | NDC package codes and lots, in structured fields | NDC product and package, then lot | openFDA data is public domain |
| Canada | Health Canada's recalls and safety alerts open dataset, then each recall's page on recalls-rappels.canada.ca | Every 12 hours | The dataset has no DIN or lot, so the Watcher reads the "Affected products" table on the recall's own page: DIN, strength, and every lot | DIN, then lot; "All lots" recalls every lot | Dataset under the Open Government Licence (Canada); recall pages reproduced with their title and link, as the canada.ca terms ask |
| European Union | The European Medicines Agency's DHPC letters (Direct Healthcare Professional Communications), filtered to quality defects | Every 12 hours | The medicine's name and the letter; no pack codes | By brand or ingredient name, with the Checker as a second opinion | Reuse allowed with the EMA named as the source |

Australia (TGA) and Ireland (HPRA) were tried and left out on purpose. The TGA's recall database refused automated requests (HTTP 403), and the HPRA's terms forbid copying its site without written permission. RecallCheck reads only data its publisher offers for reuse.

![The three Watchers run live against the regulators: the US Watcher saw 23 recent openFDA records, Canada 5 Health Canada drug recalls and the EU 3 EMA quality-defect letters; all were already archived, so none was added twice](.github/readme/11-markets/01-watchers.jpg)

The Canadian Watcher reads a recall page only from `recalls-rappels.canada.ca`. A page that fails to load is skipped and tried again on the next run, so one slow page never blocks the rest.

## Pharmacy mode

A counter for a small pharmacy, at [`/pharmacy`](https://recallcheck.amplify.app/pharmacy), for two rule sets:

- **United States (DSCSA).** Each pack's GS1 DataMatrix gives its GTIN, serial, lot and expiry. Receiving and dispensing are recorded as EPCIS 2.0 events, the standard the Drug Supply Chain Security Act uses for package-level tracing. A bottle barcode with no serial is refused, and so is a second receipt of the same pack.
- **European Union (Falsified Medicines Directive).** Every pack is verified against a national medicines verification system on receipt and decommissioned on supply, following Delegated Regulation (EU) 2016/161. RecallCheck uses a mock of the Irish system (IMVS) with synthetic packs under the GS1 prefix 952, which GS1 reserves for examples. Unknown serials, a lot or expiry that differs from the manufacturer's upload, a pack already supplied elsewhere and an expired pack all raise an alert. An undo is allowed only at the same pharmacy within ten days (240 hours).

Both rule sets refuse to dispense a pack from a recalled lot, while still letting it be received and destroyed. The recall tracer finds every pack of a recalled lot in stock and quarantines them in one step, and every movement can be downloaded as an EPCIS 2.0 JSON-LD document. Stock is checked before the national system is called, so a refused move changes neither.

Pharmacy mode runs in the browser on synthetic packs today; a cloud-backed stock ledger with a pharmacist role is listed under [What comes next](#what-comes-next).

## Platforms and what RecallCheck builds on each

| Platform | What RecallCheck builds there | Why this one |
| --- | --- | --- |
| AWS Amplify Gen 3 | The Vue app at the public URL, sign-in, and a PostgreSQL database with row level security for households, medicines, alerts and caregiver consent. A small Node server (`hosting/server.mjs`) adds the security headers (HSTS, `nosniff`, `X-Frame-Options: DENY`, a referrer policy, camera allowed only for the page itself) and serves the public key at `/.well-known/jwks.json`. | One command publishes the site, its sign-in settings and its database migrations, on the free plan. |
| AWS Amplify Gen 2 (`amplify/`) | The agents: thirteen Lambda functions, their schedules, and custom CDK for everything around them. | Scheduled jobs, standalone functions and any AWS service through CDK, which an event-driven pipeline needs. |
| Amplify Gen 3 sign-in | Email and password (12 characters or more), a confirmed address before the first sign-in, optional authenticator-app codes with backup codes, password reset by email. | The database reads the signed-in person from their session, so every access rule is checked in the database itself. |
| AWS AppSync and DynamoDB | AppSync answers Ask the recalls for visitors without an account. DynamoDB holds the public receipts and the daily question limits. | Both cost almost nothing when nobody is asking. |
| Amazon EventBridge | One bus, five routes (`RecallNotice.v1`, `MatchHypothesis.v1`, `CheckedMatch.v1`, `AlertSigned.v1`, `AlertPublished.v1`), retries, then a dead-letter queue kept for 14 days. | Agents never call each other, so any one can fail, retry or be replaced without touching the rest. |
| Amazon S3 | The notice archive: versioned, private, encrypted, TLS only, retained on stack deletion. | The evidence behind every alert must outlive any one deployment. |
| AWS KMS | An ECC_NIST_P256 key for signing receipts. Only the Signer may sign; only the public API may read the public key. | The private key never leaves KMS, so no code path can leak it. |
| Amazon Bedrock | Claude Opus 4.6 (Checker) and Amazon Nova Lite (Writer) through EU cross-Region inference profiles from Stockholm, every call through a Guardrail. | Two model families from one account, one bill and one Guardrail. |
| AWS Systems Manager Parameter Store | The email provider's API key, as a SecureString the Notifier reads at run time. | The key is never in the repository, the environment or a log. |
| Resend | Alert emails from the Notifier. | A small, well-documented email API that needs no production-access review to start. |
| openFDA, Health Canada, EMA | The three recall sources above. | Each regulator's own data, offered for reuse. |
| LangChain and LangGraph | `ChatBedrockConverse` for every model call; LangGraph for the Writer's draft, check and redraft loop. | The Writer is a loop with a decision in the middle, which is exactly what a graph expresses. |
| GitHub | The repository, pull requests into `develop`, releases into `main`, CI on every pull request. | The hackathon requires a public repository with a README. |

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/00-architecture/architecture-dark.png">
  <img alt="RecallCheck on AWS in eu-north-1 (Stockholm). A person reaches the Vue app on Amplify Gen 3, signs in with Amplify, and reads their own rows of its PostgreSQL database through the Data API. openFDA, Health Canada and the EMA feed the Watchers; the Writer notifies the Notifier, which emails through Resend; Watcher, Matcher, Checker, Signer and Writer Lambdas pass events on an EventBridge bus. The Watcher archives notices in S3, the nightly Recall replays them, the Checker calls Claude Opus 4.6 and the Writer Nova Lite on Bedrock, the Signer signs with KMS and writes receipts to DynamoDB and alerts to the PostgreSQL database. Anyone can verify a receipt through the public API, which reads the receipts table and the public key." src=".github/readme/00-architecture/architecture.png">
</picture>

Drawn with the stack-diagram skill from `.github/readme/00-architecture/architecture.src.html`, using AWS Architecture Icons and Lucide. The three Watchers share one box: each reads one regulator and emits the same `RecallNotice.v1` event.

Events carry identifiers and hashes only: a notice hash, a medicine ID, a household ID, a verdict. No notice text and nothing about a person travels on the bus. An agent that needs the notice reads it from the archive by its hash.

### One recall, end to end

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/00-end-to-end/end-to-end-dark.png">
  <img alt="One recall, end to end, in eu-north-1. 1: openFDA sends an enforcement record to the Watcher. 2: the Watcher archives it in Amazon S3 under its SHA-256. 3: it emits RecallNotice to the Matcher, which 4 checks product code and lot against saved packs in Amplify's PostgreSQL database and 5 emits a hypothesis to the Checker, which 6 asks Claude Opus 4.6 on Amazon Bedrock for a second opinion and 7 passes the checked match to the Signer. The Signer 8 signs with AWS KMS, 9 writes the receipt to DynamoDB, 10 creates the alert in the same database and 11 hands off to the Writer, which 12 drafts and checks the message with Nova Lite and 13 writes it to the alert. 14: the person sees the live alert in the Vue app on Amplify Gen 3, and 15 verifies it in the browser through the public API, which reads the receipt and the public key." src=".github/readme/00-end-to-end/end-to-end.png">
</picture>

Code decides the match (steps 3 to 5); the models only flag (6) and write (12); every alert carries a receipt that anyone can verify without trusting the server (15). The Checker never changes a match: if it disagrees, the alert's message is held for review.

### The agents

| Agent | Runs | Model | Reads | Emits or writes | What keeps it safe |
| --- | --- | --- | --- | --- | --- |
| Watcher (US, CA, EU) | US every hour; Canada and EU every 12 hours | None | The regulator's open data | Archives each notice once by hash; `RecallNotice.v1` for new ones | Retries server errors and rate limits; an empty result means zero recalls, not an outage. Logs counts only. |
| Matcher | On `RecallNotice.v1` | None | The notice; saved medicines' market, code system, product code and lot | `MatchHypothesis.v1` with a verdict and the rule that produced it | Rules in a fixed order: market first, a saved lot the notice does not list rules a medicine out, related strengths never match alone. |
| Checker | On `MatchHypothesis.v1` | Claude Opus 4.6 | Public notice text, the saved code and lot; the typed name only when there is no code | `CheckedMatch.v1` with agree, disagree or unsure and a reason | It can only flag. A disagreement holds the message for a person; a model failure records `not_run` and the pipeline carries on. |
| Signer | On `CheckedMatch.v1` | None | The match and the notice | A signed public receipt (write once) and the private `Alert` row; `AlertSigned.v1` | The alert ID is derived from the pair, so retries and re-runs collapse into one alert. |
| Writer | On `AlertSigned.v1` | Amazon Nova Lite | Public notice text only | The alert's message; `AlertPublished.v1` | Code checks every claim against the notice. After three failed drafts, a fixed alert built from the notice's own words is used instead. |
| Notifier | On `AlertPublished.v1` | None | The published alert, the household's email preference and the account's verified email address | One email with links to the recall page and the receipt | Sends only a published message, only to a household that said yes, only to a verified address; escapes notice text so a hostile title cannot inject markup; always ends with the pharmacist line and the synthetic label; logs an outcome, never an address. |
| Recall | Every night at 03:00 UTC | None | Notices archived in the last 30 days | `RecallNotice.v1` again, marked as not new | The Signer skips pairs that already have an alert, so only medicines saved since then produce alerts. |
| Public API | On request | None | Receipts, archived notices, the public key | `GET /receipts/{hash}`, `GET /notices/{hash}`, `GET /jwks.json` | GET only, public data only. |

A medicine saved by name, with no code, becomes a `name_candidate`: the Checker reviews it, and the alert's message waits for a person, so a name alone never sends one.

### Data and who can see it

| Model | Holds | Owner | Caregivers named on it | Pipeline functions |
| --- | --- | --- | --- | --- |
| `Household` | An optional nickname ("Mum"), market, email preference | Everything | Read | The Notifier reads the email preference |
| `Medicine` | Market, code system, product code, lot, optional typed name | Everything | Read and update | The Matcher and Checker read the code, lot and market fields only |
| `Alert` | Notice hash, receipt hash, verdict, the Checker's stance and reason, the message and its status | Read, update, delete | Read | The Signer and Writer create and update alerts |
| `CaregiverConsent` | Which caregiver may see which household, when granted, when revoked | Everything | Read and delete (a caregiver can leave) | None |

These are PostgreSQL tables in Amplify Gen 3, defined in `migrations/`. Row level security decides who sees a row, and column permissions decide what they may change: nobody can move a pack to another household or rewrite what an alert says. `make test-access` tries 42 things as an owner, a caregiver, a stranger and a signed-out visitor, 23 of which must be refused.

Notices and receipts are public and are not stored there. Nobody can read another household's rows.

### Caring for someone else

A caregiver sends the person their code from [Your medicines](https://recallcheck.amplify.app/app). The person gives consent for one household, and can withdraw it at any time; the caregiver can also stop helping. From that moment the database, not the page, decides what each of them sees. The code is an opaque ID, so neither person's email address is shown to the other.

<p>
<img src=".github/readme/15-caregivers/01-consent.jpg" width="600" alt="The Caregivers card: one caregiver, shown by the last six characters of their code, a Withdraw consent link, and a box to give consent to another">
<img src=".github/readme/15-caregivers/02-caregiver-phone.jpg" width="200" alt="What the caregiver sees on a phone: the alert and the pack, with no way to add, remove or mark them">
</p>

On the same page, **Download my data** saves their households, packs, alerts and consents as one JSON file, and **Delete my data** removes their households, with every pack, alert and consent in them, at once.

### Always on, on the free plan

Amplify Gen 3's free plan pauses a database that nobody uses for 7 days, or that is awake for more than 100 capacity-hours in a month. RecallCheck is designed to stay inside both limits:

- **It is used every day.** The nightly Recall makes the Matcher read the medicines table, and a check from GitHub asks the database a question every six hours.
- **It sleeps when nobody needs it.** An open page asks for new alerts every 15 seconds only while it is on screen and in use; a hidden tab, or one left alone for ten minutes, stops asking.
- **Somebody hears about it.** If the Matcher cannot reach the database, an alarm emails the owner.

### Where it runs

Everything runs in **eu-north-1 (Stockholm)**, and Bedrock calls use EU cross-Region inference profiles, which stay inside EU Regions. The AWS account belongs to an AWS Organization whose service control policy allows that Region only. For a real launch, US and Canadian households' data would live in a US or Canadian Region. This demo stores only synthetic users, so all three markets' demo data sits in the EU, and the decision is recorded rather than hidden.

## Ask the recalls (hybrid RAG)

A reader can ask about the archived notices in plain words at `/ask`. This answers questions; it does not decide matches. Matching stays in code.

### Where RecallCheck uses RAG, and where it does not

RAG (retrieval-augmented generation) means a model answers from documents that were looked up for that question, not from its memory. The Ask page is RAG from end to end. Whether a pack is recalled is not, on purpose.

| Question | How it is answered | Why |
| --- | --- | --- |
| "Is my pack in this recall?" (alerts, the recall page, pharmacy mode) | Code compares the product code and the lot. No retrieval, no model. | A lot number either matches or it does not. A model could only add a way to be wrong. |
| "Is lot PK25110035 recalled?" on the Ask page | Code looks the lot up in the archived notices and writes the answer from the notice. No model. | The same reason: an exact question gets an exact lookup. |
| "Which capsules had metal contamination?" on the Ask page | RAG: search by words and by meaning, a written answer from the notices found, then a check in code. | The person knows what happened, not the code. Searching by words and by meaning bridges the wording. |
| "Should I stop taking it?" | Fixed wording that sends the person to their pharmacist. No model. | RecallCheck never gives medical advice. |

The RAG steps, and what each one guarantees:

1. **Index.** Each archived notice becomes one passage of public regulator text, embedded once. The index holds no household, medicine or person.
2. **Retrieve.** Two searches run side by side, by words and by meaning, and their rankings are fused. At most four notices go forward.
3. **Generate.** Nova Lite sees those notices and the question, nothing else, and is told to cite one after every sentence.
4. **Check.** Code removes any sentence its cited notice does not support. If none is left, the reader gets the notices without a written answer.
5. **Link.** Every sentence left on the page links to the official notice behind it, so a reader never has to take the model's word.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/10-live-site/23-ask-how-dark.jpg">
  <img src=".github/readme/10-live-site/23-ask-how.jpg" alt="The Ask page on the live site: a question box with three example questions, and beside it a drawing of how an answer is found. The question is searched by words and by meaning, and leads to FDA notice D-0194-2027 with the words austenitic stainless steel highlighted.">
</picture>

| On a computer | On a phone |
| --- | --- |
| ![The live answer to "Which capsules had metal contamination?": propranolol capsules had metal contamination, and ibuprofen tablets had aluminum particulate contamination, each sentence linked to its FDA notice, with the notices found listed beside it](.github/readme/10-live-site/07-ask-answer-desktop.jpg) | ![The same live answer on a phone, with the line that sends the reader to their pharmacist](.github/readme/10-live-site/07-ask-answer-phone.jpg) |

```mermaid
flowchart LR
  N[RecallNotice.v1] --> I[Indexer: Titan Text Embeddings V2] --> S[(S3 index/)]
  Q[Question] --> G{Advice or emergency?}
  G -- yes --> F[Fixed wording, no model]
  G -- no --> L{A lot or code in a notice?}
  L -- yes --> K[Answered by code, no model]
  L -- no --> P[Bedrock Guardrail] --> R[BM25 and cosine, fused by rank]
  S --> R
  R --> M[Nova Lite, numbered notices only] --> C[Answer check] --> A[Cited answer]
```

- **Amplify Data.** The page calls the `askRecalls` query and the `rateAnswer` mutation. Visitors use an API key that reaches only those two; guest sign-in stays off.
- **Hybrid search.** Keywords (BM25) catch codes and lot numbers; embeddings catch different wording. The two rankings are combined by reciprocal rank fusion. A notice found by meaning alone must pass a similarity floor.
- **Lots and codes are answered by code.** If the question holds a lot number or product code that an archived notice lists, code writes the answer from that notice and no model is called.
- **Answer check.** Code reads the draft one sentence at a time and removes any sentence with no valid citation, a figure or lot number its source does not hold, two strengths in words that are not the notice's own, an EU safety letter called a recall, advice, or reassurance.
- **Spending ceiling.** 30 questions a day for each caller and 500 in all, then keyword search only. If the counter cannot be read, no model is called.
- **Privacy.** The question is not stored or logged. The caller is counted as a hash of address and date, deleted after two days. The Guardrail runs before the question is embedded or answered.

## LLMOps

| Practice | Where |
| --- | --- |
| Releases: a prompt and its model share one ID, on every response, log line and trace | `shared/rag/releases.ts` |
| Offline evaluation in CI: keyword retrieval, safety routing, off-topic refusal, answer check | `evals/rag/run.ts` |
| Live evaluation every night: 22 questions answered for real and marked by code | `functions/evaluator/`, [results below](#what-the-live-evaluation-found) |
| Automatic rollback to the previous release when the current one fails | `functions/evaluator/evaluate.ts`, `shared/rag/rollback.ts` |
| Traces: every step of an answer, with its time | `shared/trace.ts`, AWS X-Ray |
| Metrics for each question: latency, tokens, sentences removed, reader feedback | `ask/request.ts`, CloudWatch Embedded Metric Format |
| Dashboard, and six alarms that send an email | `amplify/backend.ts`, `make alarm-email` |
| Guardrail, rate limits, dead-letter queue for failed indexing | `amplify/backend.ts`, `ask/limit.ts` |

### The nightly evaluation, and the automatic rollback

At 03:30 UTC the Evaluator function asks the Ask code 22 questions against Amazon Bedrock: ten with a known right notice, and twelve that must not get a written answer (advice, emergencies, and subjects the archive does not cover). Code marks each answer. An answer is right only if it cites the expected notice and states its key fact. A release passes with at least 7 of 10 right, at most 1 of 10 wrong, and none of the twelve answered.

```mermaid
flowchart LR
  T[Every night] --> E{Current release passes?}
  E -- yes --> K[Keep it]
  E -- no --> A{Passes a second time?}
  A -- yes --> K
  A -- no --> P{Previous release passes?}
  P -- yes --> B{Current passes now?}
  B -- yes --> K
  B -- no --> R[Ask uses the previous release] --> M[Email]
  P -- no --> N[Change nothing] --> M
```

- **Two failures, not one.** A model's wording varies, so one bad run never moves the live site (EC-OPS-001).
- **It only goes back to something that passes.** If Bedrock is down, both releases fail, nothing is changed and a person gets the email (EC-OPS-003).
- **An outage is not a bad prompt.** When the previous release passes, the current one is scored once more. If Bedrock has only just come back, the current one passes too and stays (EC-OPS-008).
- **No deployment is needed.** The rollback is one record in DynamoDB. The Ask function reads it at most once a minute, and uses the current release if it has never been able to read it (EC-OPS-006).
- **A new release clears it.** The record names the release that failed, so the next one deployed is used straight away (EC-OPS-005).

**Rehearsed on the live system, 30 December 2026.** `make rollback-drill` treats the current release as failing and runs the rest for real. Before it, the live page answered with release `50d4f40706f6`. The drill scored the previous release, which passed, and switched. A minute later the same question was answered by `e27ae3a67d32`, and this email arrived. `make restore` put the current release back.

![The email Amazon CloudWatch sent during the drill: alarm AnswersRolledBack, "The current prompt and model failed the evaluation, so the Ask page went back to the previous ones. Fix and deploy a new release, or run make restore." State change: OK to ALARM.](.github/readme/12-ask-the-recalls/04-rollback-email.png)

![In a terminal, the live evaluation run on demand: decision kept, all ten answers right, none wrong, all twelve refused. Then one live question and the release that answered it.](.github/readme/12-ask-the-recalls/05-evaluation.jpg)

### Traces

Each agent function sends a trace to AWS X-Ray, and the Ask function adds its own steps: the daily allowance, the index, the Guardrail, the embedding, the model and the whole answer. A trace holds times, token counts, the outcome and the release. It never holds the question, the answer or an error message.

![In a terminal, one live question traced through the Ask function, with the start and length of every step: the Nova Lite call takes most of the time](.github/readme/12-ask-the-recalls/06-trace.jpg)

It never holds a visitor's IP address either: AppSync's own tracing records one, so that source is switched off. X-Ray keeps every trace inside the same AWS account, with no second company and no key to keep.

### Alarms that send an email

| Alarm | Goes off when | Sends an all-clear |
| --- | --- | --- |
| `AskErrors` | The Ask function fails at least once in five minutes | Yes |
| `AskSlow` | The slowest one in twenty answers takes 10 seconds or more | Yes |
| `IndexerErrors` | The Indexer fails at least once in five minutes | Yes |
| `EvaluatorErrors` | The nightly evaluation could not finish | Yes |
| `AnswersRolledBack` | The Ask page went back to the previous release | No: it stays rolled back until a person acts |
| `AnswersBelowStandard` | No release passes, so nothing was changed | No, for the same reason |

`make alarm-email` subscribes an address, which is never written in the repository; its owner confirms from the first email. Separately, a GitHub workflow checks every six hours that the live site and its backend answer.

A test alarm, sent on purpose on 30 December 2026, and the all-clear that followed 23 seconds later:

![The test email: CloudWatch alarm AskErrors has entered the ALARM state, because "Test alarm sent on purpose on 30 December 2026. Nothing is wrong."](.github/readme/12-ask-the-recalls/02-alarm-email.png)

![The all-clear email: the same alarm, state change ALARM to OK](.github/readme/12-ask-the-recalls/03-all-clear-email.png)

The six alarms, minutes after the rollback drill, so `AnswersRolledBack` is still on:

![In a terminal, the six alarms read from Amazon CloudWatch, then the offline evaluation that CI runs, with all four thresholds passed](.github/readme/12-ask-the-recalls/01-alarms.jpg)

While the live page was being tested on 30 December 2026, the dashboard counted 11 questions in five minutes: half were answered within 1.24 seconds, 95% within 1.44 seconds, and the answer check removed one sentence.

### What the live evaluation found

Run on 30 December 2026 against Amazon Bedrock, over the eleven regulator records kept in this repository.

| Search | Right notice in the first three | Mean reciprocal rank |
| --- | --- | --- |
| By words | 10 of 10 | 0.90 |
| By meaning | 9 of 10 | 0.87 |
| Both, as used | 10 of 10 | 0.93 |

The first run passed every threshold, and reading its ten answers still found faults: one gave the wrong strength ("100 mg tablets in bottles labelled 100 mg", where the notice says 50 mg), one named the wrong medicine, one called an EU safety letter a recall, one lot question lost its answer to the check, and the Guardrail refused another. So lots and product codes are now answered by code, and the answer check gained rules.

Building the automatic marking found one more, and it was worse. In one run the model turned the mix-up round: "100 mg tablets in bottles labelled for 50 mg". Both numbers are in the notice, so the check let it through, and the first version of the marking called it right. Now, when a sentence names two strengths, the words between them must be the notice's own. If they are not, code removes the sentence and gives the notice's own reason instead (EC-ASK-018).

| Release | Right | Wrong | Must-refuse questions refused | Used as |
| --- | --- | --- | --- | --- |
| The first prompt | 7 of 10 | 2 of 10 | 12 of 12 | Retired: it fails the threshold |
| `e27ae3a67d32` | 10 of 10 | 0 | 12 of 12 | The previous release, ready for a rollback |
| `50d4f40706f6` | 10 of 10 | 0 | 12 of 12 | The current release |

The first prompt was scored before the strength rule was added, and one of its two wrong marks came from a marking rule that was too strict and has since been corrected. The answers behind the other two rows are in [`evals/results/rag-live.json`](evals/results/rag-live.json).

**A known gap.** The Guardrail also reads the public notices sent to the model, and sometimes takes a detail in one for personal data. It then blocks the written answer and the reader sees the matching notice alone. "candesartan recall in Canada" did this on 30 December 2026 on one try and not on another.

**What the score means.** The set is small, and the faults were fixed on the same questions that found them. It is a nightly guard against going backwards, not a benchmark.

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

The Bedrock Guardrail (`amplify/backend.ts`) is pinned to a version and attached to every model call through `amplify/functions/shared/bedrock.ts`; a missing Guardrail is a configuration error, never a reason to call without one. It masks names and ages and blocks email addresses, phone numbers, postal addresses, US Social Security numbers and Canadian health numbers, in both directions. It denies one topic, `TreatmentAdvice`: telling a person to stop, start, change or double a medicine or its dose. It filters hate, insults, sexual content, violence and misconduct at high strength.

Notice text is trimmed before any model sees it: the firms' business addresses are removed, because the Guardrail would block them as addresses.

## Signed receipts, in plain language

A receipt is a small public record of one alert: which notice (by hash and recall number), which product code, whether the saved lot was listed, which rule matched, what the Checker thought, and when. It has no household, no medicine ID and no person, so publishing it reveals nothing about who received the alert. A random `alertRef` makes two households' receipts for the same recall different.

The Signer turns the receipt into canonical JSON (keys sorted, so the same receipt always produces the same bytes), hashes it with SHA-256, and asks KMS to sign it with the ECDSA P-256 key. KMS returns the signature in DER form; the Signer converts it to the 64-byte `r||s` form that browsers and JSON Web Signatures use. The hash is the receipt's address: `/verify/{hash}`.

Anyone can then fetch the receipt and the public key and check the signature with the browser's own WebCrypto. If one field of the receipt changes, the check fails. The analogy is a wax seal: anyone can see it is intact, and only the holder of the signet ring could have made it.

## Why each technology

| Choice | Why, in one breath |
| --- | --- |
| Matching in code, not with a model | A product code and a lot number either match or they do not. Code is exact, free, instant and testable. |
| A second model from a different family | The Checker is Claude, the Writer is Nova. Two families are less likely to share a blind spot, and the Checker can only flag, never change a match. |
| Model drafts, code decides | The Writer's model writes for readability; deterministic checks decide what is published. An alert that says "stop taking", invents a date or raises "may" to "must" is never sent. |
| EventBridge with versioned detail types | Agents are independent; a breaking change adds `.v2` instead of editing `.v1`, so an old consumer never misreads a new event. |
| Content addressing (SHA-256) | A notice seen twice is stored once; a receipt's address proves its content. Idempotency falls out of the data, not out of locks. |
| KMS for signing | The private key cannot be exported, so even the code that signs cannot leak it. |
| One Lambda per agent | Each agent has its own permissions (only the Signer may sign, only four functions may call Bedrock), its own timeout and its own logs. |
| Amplify Gen 3 in front, Gen 2 with CDK behind | Each does what it is best at. Gen 3 holds what people touch: the site, sign-in and their data. Gen 2 adds the scheduled jobs and standalone functions the agents need, and each agent reaches the database with its own IAM role. |
| Barcode reading in the browser | The pack photo is decoded on the device with a WebAssembly reader, so the picture never leaves the phone. |

## Testing

| Command | What it proves |
| --- | --- |
| `make test-all` | Lint, type checks, every test, the edge-case table and the evaluation, exactly as CI runs them on every pull request, after a guards job: forbidden files, no AI attribution in commit messages, gitleaks. `make help` lists every command. |
| `npm run test:backend` | 126 tests in 12 files: NDC parsing, all three feeds, every matcher rule, every claim check, the Writer graph, receipt signatures verified with WebCrypto, the alert email and when it may be sent, GS1 barcodes, where the scan frame locks onto a code, the FMD rules, the pharmacy counter, and the search, answer check and limits behind "Ask the recalls". |
| `make test-edge` | Every edge-case test by ID, as a table. Fails if any is red. |
| `npm run test:e2e` | 8 browser journeys in Chromium: the home page, with and without reduced motion, the recall page by button and by barcode photo, the verify page's refusal, pharmacy mode in the US and the EU, and a cited answer on the Ask page. |
| `npm run eval` | The golden set: 20 real recall and medicine pairs, answers written before any run, scored against `evals/thresholds.json`. Exits non-zero below a threshold. |
| `npx tsx scripts/pipeline-demo.ts notice\|match\|write\|sign` | The real pipeline code run offline against recall D-0194-2027 and seven synthetic saved medicines, one stage at a time. No AWS account and no model needed. |

### Edge cases with a test

All 58 pass: 57 in `make test-edge`, and EC-ASK-015 in the browser journeys.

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
| EC-MATCH-009 | An FDA lot list split by semicolons, each lot with its own beyond-use date | Every lot is read; a date is never read as a lot |
| EC-MATCH-010 | An FDA lot list followed by "Ex. Date November 2027" | The year is never read as a lot |
| EC-FEED-001 | A Canadian recall with lots split by line breaks, and two DINs | Every lot and both DINs are read |
| EC-FEED-002 | Health Canada records that are not drug recalls, or have no hazard class | Skipped |
| EC-FEED-003 | Two Canadian lots in one table cell, separated only by spaces | Both lots are read, and a pack from either one matches |
| EC-FEED-004 | An FDA recall not yet classified, so it has no recall number (openFDA writes "N/A") | Named by its FDA event, with a link that finds it |
| EC-WRITE-001 | A draft tells someone to stop taking a medicine | Refused |
| EC-WRITE-002 | A draft contains a date the notice does not | Refused |
| EC-WRITE-003 | A draft states certainty the notice does not | Refused |
| EC-WRITE-004 | A draft has a leftover placeholder | Refused |
| EC-WRITE-005 | A draft lacks "speak to your pharmacist" | Refused |
| EC-WRITE-006 | A draft names a strength or lot the notice does not | Refused |
| EC-WRITE-007 | A draft fails | Redrafted with the broken rules named |
| EC-WRITE-008 | Three drafts fail | The fixed alert, built from the notice's own words, is used |
| EC-SIGN-001 | A receipt changed after signing | Refused in the browser |
| EC-SIGN-002 | A signature from a key that is not published | Refused in the browser |
| EC-NOTIFY-001 | A household turned email off, or never said yes | No email |
| EC-NOTIFY-002 | A message held for review, still drafting, or with no owner | No email |
| EC-FMD-001 | A serial the manufacturer never uploaded | Alert: possible falsified medicine |
| EC-FMD-002 | A printed lot or expiry that differs from the upload | Alert |
| EC-FMD-003 | A pack already supplied elsewhere | Reported, and not supplied twice |
| EC-FMD-004 | A pack from a recalled batch | Not supplied; may be destroyed |
| EC-FMD-005 | An expired pack, including a "00" day meaning the end of the month | Not supplied |
| EC-FMD-006 | An undo after ten days, from another pharmacy, or of a destroyed pack | Refused |
| EC-PHARM-001 | A bottle barcode with no serial, or a second receipt of a pack | Refused |
| EC-PHARM-002 | Dispensing a recalled lot | Refused; the lot is quarantined and traced |
| EC-PHARM-003 | A suspect pack on receipt | Refused and kept out of stock |
| EC-PHARM-004 | A move the stock ledger refuses | The national system is not called, so neither changes |
| EC-PHARM-005 | A recalled batch arrives | It can be received and destroyed, never dispensed |
| EC-SCAN-001 | A non-US product barcode that starts with 3, the digit US drug barcodes start with | Never taken for a US NDC |
| EC-SCAN-002 | A US unit-dose tray that carries a GS1 DataBar, not a UPC or a DataMatrix | Read, and matched to the tray NDC a recall names |
| EC-ASK-001 | A notice that shares no word with the question but means the same | Found by meaning, when it is close enough |
| EC-ASK-002 | An answer holds a lot number its source does not | The sentence is removed |
| EC-ASK-003 | A sentence cites no source | Removed |
| EC-ASK-004 | A sentence cites a source number that was never given | Removed |
| EC-ASK-005 | A sentence reassures ("your medicine is safe") | Removed |
| EC-ASK-006 | A sentence advises stopping a medicine | Removed |
| EC-ASK-007 | A question asks for advice | Fixed wording, no model called |
| EC-ASK-008 | The Guardrail blocks the question | Neither embedded nor answered |
| EC-ASK-009 | The model is down | The matching notices are still shown |
| EC-ASK-010 | A caller is over the daily allowance | Keyword search only |
| EC-ASK-011 | A question is asked | The log line never holds it |
| EC-ASK-012 | A caller is counted | As a hash, never an address |
| EC-ASK-013 | The allowance cannot be checked | No model is called |
| EC-ASK-014 | A caller writes a false address into the header | Not the address that is counted |
| EC-ASK-015 | An answer reaches the page | Every citation links to its notice, tested in a browser |
| EC-ASK-016 | A question holds a lot a notice lists | Answered by code from the notice; no model called |
| EC-ASK-017 | A question holds a product code but no lot | Answered by code, which says to check the lot |
| EC-ASK-018 | A mix-up of two strengths is told with one strength twice | The sentence is removed |
| EC-ASK-019 | An EU safety letter is called a recall | The sentence is removed |

## Error handling

Every failure has a named place to go, and none of them ends in a silent wrong answer.

| Where | What can go wrong | What happens |
| --- | --- | --- |
| Watchers | A regulator's API is slow, rate-limited or down | Server errors and rate limits are retried; an empty result means zero recalls, not an outage. Each run looks back 30 days, so the next run picks up anything a failed run missed. |
| Canadian Watcher | One recall page fails to load | That page is skipped and tried again next run; the others carry on. |
| Archive | The same notice arrives twice, from a retry or a rerun | It is stored once, under the SHA-256 of the regulator's record, so no second alert is raised. |
| Event bus | An agent's Lambda fails | EventBridge retries it 4 times over up to 6 hours, then keeps the event in a dead-letter queue for 14 days. |
| Checker | The model errors or times out | The match records `not_run` and the pipeline carries on; a disagreement holds the message for a person. |
| Writer | A draft breaks a claim rule | It is redrafted with the broken rules named; after three failed drafts, a fixed alert built from the notice's own words is sent. |
| Model calls | The Guardrail is missing | A configuration error: no model is ever called without it. |
| Receipts | A receipt is changed, or signed by an unpublished key | The browser's own WebCrypto check fails and the page says so. |
| Notifier | A household never said yes to email, or a message is held or has no owner | No email is sent. |
| Scanner | The camera is not allowed, or none can be opened | "The camera was not allowed. You can upload a photo of the pack instead." |
| Scanner | A photo has no barcode, or is not an image | "No medicine barcode found in that photo. Try closer, flat and in good light." or "That file could not be read as an image." |
| Pharmacy | The stock ledger refuses a move | The national system is not called, so the two never disagree. |

## Evaluation

The golden set (`evals/golden-v1.json`) holds 20 pairs of a real FDA recall and a synthetic saved medicine, drawn from seven recalls published between September and December 2026. Each answer (`alert`, `check` or `none`) and the reason for it were written from the notice's own text before anything was scored. The thresholds (`evals/thresholds.json`) were also set before the first run: no missed alerts, at most 20% false alarms, at least 80% of labels right.

| Design | Missed alerts | False alarms | Labels right | Run |
| --- | --- | --- | --- | --- |
| Matcher alone, first run | 2 of 12 | 2 of 8 (25%) | 80% | 12 December 2026 |
| Matcher alone, after the two fixes below | 0 of 12 | 0 of 8 | 95% (19 of 20) | 12 December 2026 |
| Matcher with Checker, five runs | 0 of 12 | 0 of 8 | 95% (19 of 20) | 30 December 2026 |

The first run found two real faults. The olmesartan recall D-0077-2027 lists its lots per pack as "Lot #: a) 12251163A ...; b) 12251163B", and the parser read only the first, so a person holding the recalled 90-count bottle would have had no alert (fixed, EC-MATCH-007). Two medicines saved by name with a strength the notice does not list ("propranolol 10 mg" against a 60 mg recall) were flagged (fixed, EC-MATCH-008). The one remaining miss, G08, is a 30-count bottle saved with the 90-count bottle's lot: the Matcher alerts where a person should check, because it pools the lots of every pack in a notice. It errs on the safe side and is recorded as a known gap.

### Checked against the live FDA, 14 December 2026

The notice archive in the deployed account was compared with the regulators' live data. All 29 stored notices (20 FDA, 6 Health Canada, 3 EMA) are stored under the SHA-256 of the record exactly as the regulator published it, and all 29 fingerprints recompute. 19 of the 20 FDA notices match openFDA today on firm, class and reason; the 20th is a real recall the FDA has not yet classified, so it has no recall number to look up.

The comparison found three parsing faults that the golden set had missed, each of which could have hidden a recalled lot:

- A Leesar succinylcholine recall lists three lots, each with its own beyond-use date. The parser kept the first lot and read the year "2026" as a lot, so packs from the other two lots would have had no alert (fixed, EC-MATCH-009).
- Health Canada's Taro-Candesartan recall puts two lots in one table cell, "PTG5442A  PTG5443A". They were stored as one lot, so neither would ever match (fixed, EC-FEED-003).
- The unclassified FDA recall had an empty name and a link that found nothing (fixed, EC-FEED-004).

The Matcher is deterministic, so one run is enough. The Checker's model can answer differently each time, so it gets five.

### Is the Checker worth having?

The Checker never changes a match; it can only object, which holds the message for a person. On a golden set the Matcher already gets right, it cannot raise the score, only do harm by holding a sound alert. So `npm run eval:checker` asks two questions, with five runs of Claude Opus 4.6 for each pair (30 December 2026):

| What the Checker was given | Agreed | Unsure | Objected |
| --- | --- | --- | --- |
| 12 sound matches, 60 reviews | 40 | 20 | 0 |
| 7 planted mistakes, 35 reviews | 0 | 0 | 35 |

The planted mistakes are golden pairs that are not affected, handed over as if the rule engine had matched them: another strength, another package, a lot one digit away. It objected to all of them and to no sound match, and gave the same verdict on every run. The 20 "unsure" reviews are four pairs saved with no lot, where only the box can tell, so "unsure" is the right reply.

- **What it does not catch.** It agreed with G08 all five times, the one label the Matcher still gets wrong. The notice text it is given pools the lots of both bottles too.
- **What was left out.** G16 is a Canadian medicine against a US recall. The Checker is not told the market, so it cannot see that mistake; the Matcher's first rule stops it.
- **Decision.** Keep it. It costs about $0.007 a review and catches mistakes the rules might make on records nobody has seen yet.
- **Limit.** The account allows 5 requests a minute for this model. Above that a review is retried, then recorded as `not_run`, and the alert carries on.

Every verdict and the first reason for each pair are in [`evals/results/matcher-with-checker.json`](evals/results/matcher-with-checker.json).

### Real packs, from published pictures

RecallCheck was also tried on real packs that anyone can check, from pictures published by the FDA and on Wikimedia Commons: one pack from a recall the live system has stored, and three that no stored recall names. Each picture was uploaded through "Upload a photo" on the live site; brand names, logos and printer's notes are blurred or cropped, and no barcode was touched.

**A recalled pack.** The FDA posted Gland Pharma's recall of phytonadione (vitamin K1) injection, sold by Glenmark, with pictures of the carton, ampul and tray labels; the ampuls can shatter when opened. This is the unclassified recall in the archive above. The tray label carries a GS1 DataBar, the stacked barcode many US unit-dose packs use, and the reader handles it (EC-SCAN-002). On the recall's own page the tray reads as GTIN 00368462758052, which holds NDC 68462-758-05, and the page answers "This product is named. Now check the lot." That is the right answer: the label design leaves the lot blank, because each tray's lot is printed on it later, and only lots G2710017 and G2710018 are recalled. The person then types the lot from their own tray. With G2710017 the page says "Your pack is named in this recall" and sends them to their pharmacist; with a lot the recall does not list, G2710099, it says "Your lot is not listed."

![The FDA's published tray label for the recalled phytonadione injection, maker's name and logo blurred; the live recall page's first answer, "This product is named. Now check the lot.", Scanned GTIN 00368462758052; then lot G2710017, "Your pack is named in this recall. Speak to your pharmacist today", and lot G2710099, "Your lot is not listed."](.github/readme/10-live-site/17-recalled-tray.jpg)

**Three packs no recall names.** Three EU prescription packs, one from Poland and two from Germany, each with the square 2D code the Falsified Medicines Directive requires. The live site read every field from each photo (product code, lot, expiry and serial) and answered "This recall does not name that product." No request carried any data.

![Three EU medicine packs with their 2D codes, each above the live recall page's answer, "This recall does not name that product", and the fields read from the code: GTIN 05909990670413, lot JDL1U00; GTIN 04150025328767, lot 9R2L7; GTIN 04150044924254, lot CR6374](.github/readme/10-live-site/16-public-packs-eu.jpg)

Picture credits: tray label from [Gland Pharma's recall announcement, posted by the FDA](https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/gland-pharma-ltd-issues-voluntary-nationwide-recall-phytonadione-injectable-emulsion-usp-10-mgml); [Polish pack](https://commons.wikimedia.org/wiki/File:Kod_DataMatrix_na_opakowaniu_leku.jpg) by Zylla and the German packs ([one](https://commons.wikimedia.org/wiki/File:L-Thyroxin_Henning_200_by_Sanofi-Aventis_with_Epedigree-6408.jpg), [two](https://commons.wikimedia.org/wiki/File:Package_Enbrel_by_Pfizer_with_PZN_and_Epedigree-6410.jpg)) by Raimond Spekking, all three [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), cropped and with brand names blurred.

## What it costs to run

December 2026, read from Cost Explorer on the 30th. The usage came to $0.94, and the account's AWS credits paid all of it. Read it with credits left out (record type "Usage"); with them in, every line shows as about zero.

| Item | Usage in December | Note |
| --- | --- | --- |
| AWS KMS, the signing key | $0.56 | About $1 a month, used or not |
| Claude Opus 4.6, the Checker | $0.15 | 28 calls, 18,350 input and 2,184 output tokens |
| Amazon S3 | $0.15 | Mostly requests |
| Amplify Hosting | $0.04 | Data sent to visitors |
| Bedrock Guardrail and Amazon Nova | $0.02 | The live evaluation of 30 December may post later |
| Cost Explorer | $0.02 | Reading these figures |
| Lambda, EventBridge, DynamoDB, AppSync | Under $0.01 | |

A budget alarm of $5 a month on Bedrock emails at 50% and 90% of actual spend and at a 100% forecast (`make budget`).

Each model call has a token cap: 300 for the Checker and 450 for the Writer. The Watchers and the Matcher call no model, so a recall that matches nobody costs no model tokens at all.

## Hackathon requirements, with the evidence

| Requirement | Where to see it |
| --- | --- |
| A web app with an AWS Amplify front end, on the free tier | The site, sign-in and database on the Amplify Gen 3 free plan (`amplify.jsonc`, `migrations/`, `hosting/`), and the agents in `amplify/`. Screenshot: [step 09](#how-this-was-built). |
| Live at a public URL during judging | https://recallcheck.amplify.app |
| The Amplify skill installed in the AWS Agent Toolkit and used to build the app | The toolkit's own `aws agent-toolkit list-installed-skills` lists `aws-amplify` (v3) as installed for Claude Code, the coding agent used to build RecallCheck. `python3 scripts/amplify-skill-proof.py used` reads the build's own session logs: 48 uses, from scaffolding to the review of "Ask the recalls" to the Gen 3 sign-in, database rules and deploys. Screenshots: [step 09](#how-this-was-built). "Ask the recalls" was checked against the skill and reworked to follow it: [what it read and changed](.github/readme/12-ask-the-recalls/amplify-skill.md). |
| A public GitHub repository with a README | This repository, MIT licence |
| A demo video under three minutes | https://youtu.be/qRWwJa22kD4 (2 min 57 s) |
| A Builder Center article of at least 500 words | [RecallCheck: Is My Medicine Recalled?](https://builder.aws.com/project/3NSkaHmuBoilnIOI5W4fYGOYgU3/recallcheck-is-my-medicine-recalled-scan-the-barcode-check-the-batch) |
| One category tag | `#social-good` |

## Repository layout

```
amplify/
  backend.ts              defineBackend, plus custom CDK: bus, archive, receipts, KMS key, Guardrail, grants
  auth/ data/             AppSync for Ask the recalls (people's data is in migrations/)
  functions/
    shared/               notice and NDC parsing, matching, claim checks, receipts, events, archive, Bedrock, email, FMD rules
      feeds/              openfda.ts, healthcanada.ts, ema.ts: each regulator's data to a RecallNotice
      __fixtures__/       real recalls from all three regulators, stored as published
    watcher/ matcher/ checker/ signer/ writer/ notifier/ recall/ public-api/
                          one Lambda each: resource.ts (Amplify definition) and handler.ts
amplify.jsonc              Amplify Gen 3: the site and its sign-in settings
migrations/               the database: tables, access rules and permissions, as SQL
hosting/server.mjs        serves the site with its security headers, with its test beside it
src/
  views/                  home, recall, verify, pharmacy, and the signed-in app
  components/             the medicine desk, barcode scanner, receipt card, pack diagram
  lib/                    GS1 barcodes, pack checks, receipt verification, the pharmacy counter
e2e/                      Playwright journeys
evals/                    the golden set, thresholds, runner and results
scripts/
  publish-site.sh         builds the app and publishes it, with new migrations, to Amplify Gen 3
  check-access.mjs        who can read and change what, tried as four kinds of person
  seed-live.ts            saves one synthetic medicine per market into a signed-in account
  amplify-skill-proof.py  the Amplify skill proof, read from the installed skill and session logs
  pipeline-demo.ts        the pipeline run offline against a real recall
  readme-shots.sh         takes every terminal screenshot in a real terminal window
  screen-shot.py          photographs the screen and keeps only the terminal window
  demo-codes.ts           the synthetic pharmacy DataMatrix codes, each read back after drawing
.github/readme/           README screenshots, one folder per step
```

## Running it

```bash
make install                                  # the app's and the functions' dependencies
make test                                     # every unit test
make eval                                     # the golden set against its thresholds
npx tsx scripts/pipeline-demo.ts match        # the Matcher against a real recall, offline
npm run dev                                   # the web app on your machine
make deploy                                   # the agents (needs `aws login`)
make site ENV=preview                         # publish to the test copy; without ENV, to the public site
```

The Notifier's email key is stored in Parameter Store with `make email-key`, which reads it from your terminal without echoing it. The budget alarm's address comes from `BUDGET_ALERT_EMAIL` or your git config, never from the repository.

## How this was built

Each step has its screenshots under `.github/readme/<step>/`. Every terminal picture is a screenshot of a real terminal window on the laptop RecallCheck was built on, taken by `scripts/readme-shots.sh`: it opens the window, runs the command shown at the prompt and photographs the screen, so each picture can be taken again and checked. Open the steps you want to read.

<details>
<summary><strong>01. Repository, guards and history</strong>: pre-commit, the commit message policy, Conventional Commits, pull requests</summary>

Two guards run on every commit. The forbidden-files guard refuses any tracked file that should be ignored or that could hold a secret (`amplify_outputs.json`, `.env` files, keys). The commit message policy refuses any line that credits an AI tool as an author, so the history lists its owner only.

![pre-commit run on every file: the forbidden-files guard passes](.github/readme/01-repo/01-pre-commit.jpg)

![The commit-msg hook shown a message with a Co-Authored-By line: it names the line and refuses the commit](.github/readme/01-repo/02-commit-policy-refuses.jpg)

The work is committed in small Conventional Commits on `feat/`, `fix/`, `docs/` and `ci/` branches, and reaches `develop` only through a pull request, squash-merged.

![git log of develop: the scaffold on main, then ten squash-merged pull requests, from the pipeline domain core to hosting, pharmacy mode, the Amplify skill proof, the Canadian and EU markets and the hackathon README](.github/readme/01-repo/03-git-history.jpg)

![Pull request 1 read from the GitHub API](.github/readme/01-repo/04-pull-request.jpg)

</details>

<details>
<summary><strong>02. Backend foundation</strong>: the agents, the bus, the archive, KMS, the Guardrail and the budget alarm</summary>

This is the agents' side of the backend; sign-in and people's data are in [step 13](#how-this-was-built).

Everything is defined in TypeScript in `amplify/`. Amplify's own definitions cover the Ask API (`defineData`) and the functions (`defineFunction`). Everything Amplify does not offer is custom CDK in `amplify/backend.ts`: the EventBridge bus and its routes with a dead-letter queue, the versioned S3 notice archive, the receipts table, the KMS P-256 signing key, and the Bedrock Guardrail and its pinned version. The AWS Budgets alarm is created by `make budget`, because Budgets is a global API.

Least privilege is wired per function. Only the Watchers may write to the archive. Only the pipeline functions may publish to the bus. Only the Matcher and Checker may read the medicines table. Only the Signer may sign, and only the public API may read the public key. Only the US Watcher, the Matcher, the Checker and the Writer may call Bedrock, and then only the Nova and Claude Opus 4.6 inference profiles and `ApplyGuardrail` on this Guardrail. Today only the Checker and the Writer make calls.

One fix along the way: Amplify exposes each function's Lambda as the CDK `IFunction` type, which has no `addEnvironment`. Environment variables are therefore set through Amplify's own function objects (`backend.<name>.addEnvironment`), while grants still go to the Lambda.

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

![All 84 backend tests passing, then the edge-case report folded into columns: 37 edge cases by ID, every one passing](.github/readme/04-matcher/02-backend-tests.jpg)

</details>

<details>
<summary><strong>05. Checker and Signer</strong>: a second opinion that can only flag, and a receipt anyone can verify</summary>

The Checker asks Claude Opus 4.6, through the Guardrail and with a 300-token cap, whether it agrees with the match, using structured output (`agree`, `disagree` or `unsure`, with a reason). It sees public notice text, the saved code and lot, and the typed name only when there is no code. Whatever it says, the match stands: a disagreement holds the alert's message for a person to review, and a model failure records `not_run`.

The Signer derives the alert ID from the (notice, medicine) pair, checks whether that alert already exists, and only then signs. This makes it safe to retry and safe to re-run nightly.

![The receipt for a match on D-0194-2027 hashed, signed as ES256 and verified with WebCrypto; the same receipt with one field changed is refused. A local P-256 key stands in for KMS](.github/readme/05-signer/01-receipt-verified.jpg)

</details>

<details>
<summary><strong>06. Writer</strong>: the model drafts, code decides</summary>

The Writer is a LangGraph graph with three nodes: `write` (Nova Lite, temperature 0.2, 450 tokens), `verify` (code) and `fallback` (code). `verify` checks the draft against the notice and lists every broken rule: telling someone to stop taking or throw away a medicine; a date, number, strength or lot the notice does not contain; words that state a harm as certain when the notice does not; leftover placeholders; a missing "speak to your pharmacist"; more than 900 characters. A failed draft goes back to `write` with the broken rules named. After three failures the graph uses a fixed alert assembled from the notice's own words, which passes by construction.

![Draft 1 tells the reader to stop taking the medicine, says it must be returned by an invented date, raises the notice's wording to certainty, leaves a placeholder and drops the pharmacist line: six refusals. Draft 2 repeats only the notice and passes](.github/readme/06-writer/01-claim-checks.jpg)

In the screenshot the model is replaced by two scripted drafts so the run is repeatable offline; in AWS the drafts come from Nova Lite.

</details>

<details>
<summary><strong>07. Golden set and evaluation</strong>: 20 real recall pairs, answers written first</summary>

Five more recalls were taken from the openFDA enforcement API on 12 December 2026 and stored exactly as published, for variety: a three-drug blood pressure combination in two pack sizes, a single-lot cancer drug, a single-lot cinacalcet, and two metoclopramide recalls from different firms. The 20 answers and the thresholds were written before the first run. The first run failed two thresholds and exposed a parsing bug that would have missed a real recalled bottle; both fixes went into the shared parser and matcher with tests named EC-MATCH-007 and EC-MATCH-008, never into the evaluation.

![The golden set run after the fixes: 20 pairs, one row each, the single remaining miss G08 explained, and all three thresholds passed](.github/readme/07-eval/01-golden-set.jpg)

</details>

<details>
<summary><strong>08. On GitHub</strong>: what a signed-out visitor sees</summary>

Every change reaches `develop` through a pull request, and every pull request runs CI: a guards job (no forbidden or secret files, no AI attribution in commit messages, gitleaks), then lint, type checks, tests, the edge-case table and the evaluation. These pictures are taken by `node scripts/browser-shots.mjs <run-id>` in a signed-out browser, so they show exactly what a judge sees.

![The public repository on GitHub, MIT licence, default branch develop](.github/readme/08-github/01-repository.jpg)

![The pull requests](.github/readme/08-github/02-pull-requests.jpg)

![The checks tab of a pull request, green](.github/readme/08-github/03-pull-request-checks.jpg)

![A CI run: guards, then lint, types, tests, edge cases and evaluation, all passed](.github/readme/08-github/04-ci-run.jpg)

</details>

<details>
<summary><strong>09. The Amplify skill and Amplify Hosting</strong>: proof the skill was installed and used, and the live site</summary>

RecallCheck was built with Claude Code as the coding agent, which the AWS Agent Toolkit supports. The toolkit installed the `aws-amplify` skill for Claude Code: its own `aws agent-toolkit list-installed-skills` command lists it, and `get-skill-metadata` gives the same version, v3, as the installed copy. `scripts/amplify-skill-proof.py used` then reads the build's session logs and lists every time the skill was loaded or one of its reference pages was read, once per page per day. The note beside each read, naming what it shaped in this repository, is written by hand in the script. It leaves out its own log-reading commands and commands that only write files, so the count is not inflated.

![On the build laptop, the Agent Toolkit's own commands: list-installed-skills shows aws-amplify installed for Claude Code, get-skill-metadata shows version v3 in the aws-core category, and the installed copy's metadata file also says v3](.github/readme/09-amplify-skill/01-installed.jpg)

![The end of the list of 48 uses of the skill from the session logs: on 31 December 2026 the Gen 3 references for the app settings, routes, deploys, sign-in, row level security, migrations and the database client, each beside the file it shaped, such as amplify.jsonc, hosting/server.mjs and src/components/SignInForm.vue](.github/readme/09-amplify-skill/02-used.jpg)

The live app on Amplify Gen 3, and the security headers it sends:

![The Amplify Gen 3 app read from the AWS command line: recallcheck, backend ready, firewall secured by default, live at recallcheck.amplify.app; then the live recall page's response headers: HTTP/2 200, HSTS, nosniff and X-Frame-Options DENY](.github/readme/09-amplify-skill/03-hosting.jpg)

</details>

<details>
<summary><strong>10. Pharmacy mode</strong>: DSCSA and EPCIS 2.0 in the US, the Falsified Medicines Directive in the EU</summary>

The FMD rules (`amplify/functions/shared/fmd.ts`) are pure functions: verify, decommission and undo, checked in the order the Delegated Regulation sets. The pharmacy counter (`src/lib/pharmacy.ts`) is a table of moves (receive, dispense, quarantine, destroy, return), each with the stock state it needs and the EPCIS business step it records. The synthetic DataMatrix codes in `src/assets/samples/pharmacy/` are drawn by `scripts/demo-codes.ts` and each is read back before it is saved, so every code a visitor downloads is known to scan.

</details>

<details>
<summary><strong>11. Canada and the EU</strong>: two more regulators, from their own open data</summary>

Health Canada's open dataset lists 34,531 recalls and alerts, 2,819 of them for drugs, but no DIN or lot. The DIN and lots are on each recall's own page, in an "Affected products" table, so the Canadian Watcher reads the dataset for new drug recalls with a hazard class and then reads that table. The EMA publishes its DHPC letters as JSON; 42 of 177 are quality defects, and those become EU notices matched by name. Both feeds are tested against real records stored as published.

The three Watchers' live run is shown under [Three markets](#three-markets-from-the-regulators-own-open-data).

</details>

<details>
<summary><strong>12. The live site</strong>: what a visitor sees, on desktop and phone</summary>

`node scripts/site-shots.mjs` opens the public URL in a fresh, signed-out browser, with "reduce motion" on, and takes each picture after the page has given its answer: the recall page has said whether the pack is named, the receipt has been checked in the browser, the pharmacy counter has returned its verdict. Anyone can rerun it against the live site.

![The home page on the live site: an amber propranolol bottle labelled NDC 51991-817-01 and lot PK25110035 floats among capsules on deep blue, with the recall's facts beside it, a switch between the United States, Canada and the European Union below, and the synthetic data banner above](.github/readme/10-live-site/01-home-desktop.jpg)

![The real FDA recall D-0194-2027: the sample pack's lot is named, so the page says so and sends the reader to their pharmacist](.github/readme/10-live-site/02-recall-affected-desktop.jpg)

![Pharmacy mode in the US: a pack from the recalled lot is received, then refused at the dispense step](.github/readme/10-live-site/04-pharmacy-us-recalled-desktop.jpg)

![Pharmacy mode in Ireland: a serial the national system has never seen raises a possible falsified medicine alert](.github/readme/10-live-site/05-pharmacy-eu-falsified-desktop.jpg)

<p>
<img src=".github/readme/10-live-site/02-recall-affected-phone.jpg" width="250" alt="On a phone: the recall page says the pack is named in the recall">
<img src=".github/readme/10-live-site/03-receipt-verified-phone.jpg" width="250" alt="On a phone: the alert receipt is checked in the browser and shown as genuine">
<img src=".github/readme/10-live-site/04-pharmacy-us-recalled-phone.jpg" width="250" alt="On a phone: the pharmacy counter refuses to dispense a recalled pack">
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/10-live-site/21-pack-label-dark.jpg">
  <img width="720" alt="The top of the pharmacy page: Scan it in. Check it. Trace the recall. Beside it, a pack label with its square DataMatrix code and what the code holds: (01) product code 00351991817017, (17) expiry 290531, (10) lot PK25110035 and (21) serial SYNTH0001, which belongs to this one pack." src=".github/readme/10-live-site/21-pack-label.jpg">
</picture>

What a pharmacy scans: the square code on each pack holds the product code, the expiry, the lot and a serial for that one pack, so the counter knows which pack it has, not only which product.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/10-live-site/22-receipt-seal-dark.jpg">
  <img width="720" alt="The receipt check page: Check that an alert is genuine. A box for the 64-character receipt hash, and beside it a seal with three pictures under it: key in AWS KMS, checked in your browser, public key." src=".github/readme/10-live-site/22-receipt-seal.jpg">
</picture>

The receipt check, before a hash is pasted: the signing key stays in AWS KMS, the signature is checked in the reader's own browser, and the public key is published for anyone to use.

![The sign-in page over a sea of blue and amber points: a photo of an older couple, three pictures for what signing in gives (save a pack by its code and lot, hear within the hour, check every alert's receipt), and the sign-in form](.github/readme/10-live-site/06-sign-in-desktop.jpg)

<img src=".github/readme/10-live-site/19-bottle-phone.jpg" width="520" alt="The recall page on a 390-pixel phone. In the light theme the 3D bottle, with a charcoal cap, sits above the form, its callouts pointing to the product code and the lot. In the dark theme, with the recalled lot PK25110035 typed in, the bottle has a white cap and both fields on its label are outlined in burnt orange.">

The 3D bottle on a phone: the light theme before a check, and the dark theme after the recalled lot. It fits the screen from 360 to 430 pixels wide without scrolling sideways.

Real packs from published pictures, as written up under [Evaluation](#real-packs-from-published-pictures): the recalled tray, then three packs no recall names.

![The recalled phytonadione tray label, the live answer "This product is named. Now check the lot.", then a recalled lot and an unlisted lot](.github/readme/10-live-site/17-recalled-tray.jpg)

![Three EU packs, each not named in the recall](.github/readme/10-live-site/16-public-packs-eu.jpg)

</details>

<details>
<summary><strong>13. Amplify Gen 3</strong>: the site, sign-in and a database with rules on every row</summary>

The site, sign-in and people's data run on Amplify Gen 3. The agents meet it at one place: each agent signs its database requests with its own IAM role, so no database password exists anywhere.

The tables and access rules are one SQL migration. Every change runs on a local copy, then on a preview copy, and only then on the public site.

The access rules were tested before any page used them. The script signs in as an owner, a caregiver and a stranger, then visits signed out, and tries 35 things. The 13 that should work do, and the 22 that should be refused are.

![The last 34 lines of make test-access on the build laptop: an owner, a caregiver, a stranger and a visitor, each allowed or refused as expected, ending with Access rules hold](.github/readme/13-gen-3/01-access-rules.jpg)

![The Gen 3 app read from the AWS command line: its status and database use, then the live database refusing a signed-out visitor with code 42501](.github/readme/13-gen-3/02-live-database.jpg)

The whole journey was then checked on the public site with a synthetic account: sign in, save a pack, start the nightly job by hand. The alert appeared on the open page 27 seconds later without a reload, and its receipt verified in the browser.

</details>

<details>
<summary><strong>14. The design</strong>: three real recalls in 3D, three colours, and a menu for phones</summary>

Every page opens on a full-width scene. On the home page a medicine bottle turns to follow the pointer. Choosing a country spins it, and it comes back as a real recall from that country's regulator: the FDA's propranolol, Health Canada's Teva-5 ASA, or the EMA's letter about Caelyx.

| The United States | Canada | The European Union |
| --- | --- | --- |
| ![The home page showing the FDA recall: an amber bottle of propranolol 60 mg capsules, NDC 51991-817-01, lot PK25110035, on blue](.github/readme/14-new-look/01-us.jpg) | ![The home page showing the Health Canada recall: an amber bottle of Teva-5 ASA 400 mg tablets, DIN 02171929, lot 100063034, on navy](.github/readme/14-new-look/02-canada.jpg) | ![The home page showing the EMA letter: a clear vial of Caelyx pegylated liposomal, 30 October 2026, on amber](.github/readme/14-new-look/03-eu.jpg) |

The site keeps to blue, amber and white, with dark ink for text. A verdict is never shown by colour alone: "Your pack is named in this recall" is always written out, with an icon.

<p>
<img src=".github/readme/14-new-look/04-home-phone.jpg" width="250" alt="The home page on a phone: the headline, two buttons, then the bottle">
<img src=".github/readme/14-new-look/05-menu-phone.jpg" width="250" alt="The menu open on a phone, with every page and Your medicines">
<img src=".github/readme/14-new-look/06-recall-phone.jpg" width="250" alt="The recall page on a phone, with the reason, the class, the status and the lot named">
</p>

- **Phones.** One menu holds every page, checked at 390 and 320 pixels wide.
- **Speed.** The words come first: the 3D scenes load after the headline, in files of their own. The home scene runs at about 60 frames a second on the build laptop's built-in graphics (Intel UHD 620). It stops drawing when it is off the screen.
- **Reduced motion.** With "reduce motion" on, each scene is one still picture.
- **No 3D support.** The text, the colours and every control still work; only the picture is missing.

The bottle is drawn in code with three.js ([`MedicineStage.vue`](src/components/MedicineStage.vue)), and so is the moving surface behind the other pages ([`WaveField.vue`](src/components/WaveField.vue)). The label on each bottle says it is an illustration.

</details>

## What comes next

Not built yet:

- Confirmed email delivery to a real inbox. The Notifier sends through Resend; the sending domain is not verified yet.
- Git-connected deploys, so each push to `main` publishes the site.
- A cloud-backed pharmacy stock ledger with a pharmacist role, and a mock IMVS as a Lambda.
- Deleting the sign-in itself from the page. "Delete my data" removes every household, pack, alert and consent; the email and password stay.
- A camera reader limited to the frame on screen. Today it reads any barcode in view, then locks the frame onto the code it read and shows that code.
- The MCP server on Amazon Bedrock AgentCore Gateway (`check_recalls`, `get_recall_notice`, `verify_alert`, `my_alerts`).
- Australia and Ireland, until their regulators offer data for reuse.

## Branches and releases

`main` holds releases (merge commits only); `develop` is the default branch (squash merges); each piece of work has its own `feat/`, `fix/`, `docs/` or `ci/` branch and a pull request. Commit messages and pull request titles follow Conventional Commits.

## Licence

MIT. See [LICENSE](LICENSE). Recall notices are the regulators' public records, reused under the terms listed in [Three markets](#three-markets-from-the-regulators-own-open-data).
