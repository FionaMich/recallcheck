# RecallCheck

Medicine recall alerts for patients, caregivers and small pharmacies, in the United States, Canada and the European Union. Save the medicines you or a family member take, by the code on the box and the lot number. When one of them is recalled, RecallCheck sends a plain-language alert that links to the official notice, tells you to speak to your pharmacist, and carries a signature anyone can check in a browser. Pharmacies get a counter that refuses to dispense a recalled pack and traces where a recalled lot went.

**Live:** https://main.d3nvjgcuue3k65.amplifyapp.com, on AWS Amplify Hosting.

**Every household, person, saved medicine and pharmacy pack in this repository and on the live site is synthetic.** Recall notices are real public records from the regulators. RecallCheck does not give medical advice.

Built for the AWS Builder Center hackathon "Amplify Your Ideas" (7 December 2026 to 15 January 2027), category `#social-good`.

## Try it in two minutes

No account is needed for any of these.

| Open | What to do | What you should see |
| --- | --- | --- |
| [The home page](https://main.d3nvjgcuue3k65.amplifyapp.com/) | Scroll | The story of one real recall, and how six agents turn it into one alert |
| [A real recall](https://main.d3nvjgcuue3k65.amplifyapp.com/recall/sample) | Press "Try the recalled pack", scan the pack's barcode with your camera, or upload a photo of it | "Your pack is named in this recall", then "Speak to your pharmacist". Change the lot and it says the lot is not listed. |
| [A signed receipt](https://main.d3nvjgcuue3k65.amplifyapp.com/verify/ac30c6746cc7b4ed35901cd98bfc3548b258572a845371473a485c98754fe860) | Wait a second | "Genuine": the signature was checked in your browser against the public key at [`/.well-known/jwks.json`](https://main.d3nvjgcuue3k65.amplifyapp.com/.well-known/jwks.json) |
| [Pharmacy mode](https://main.d3nvjgcuue3k65.amplifyapp.com/pharmacy) | Choose Dispense, then "Scan this" on pack SYNTH0001 | "Do not dispense": the lot is recalled. Then switch to Ireland, choose Receive and scan EUSYN9999: "Alert: possible falsified medicine". |
| [Your medicines](https://main.d3nvjgcuue3k65.amplifyapp.com/app) | Create an account (email, then an authenticator app if you want MFA) | Add a medicine by its US NDC, its Canadian DIN, or its EU name. A household can be in any of the three markets. |

## At a glance

| | |
| --- | --- |
| Problem | Recalls are published as regulator records written for the trade: NDC or DIN codes, lot numbers, recall classes. A family looking after an older parent has no practical way to know that the bottle in the cupboard is one of them. Small pharmacies check by hand. |
| What RecallCheck does | Watches three regulators' open data, matches each new recall against the codes and lots people have saved, has a second model check the match, signs a public receipt with a key held in AWS KMS, writes a short alert that code has checked word by word against the notice, and emails it. |
| Shape | An AWS Amplify Gen 2 backend in TypeScript; ten Lambda functions (three Watchers, six more agents and a public API), the agents passing typed events on an Amazon EventBridge bus; notices archived in S3 by their SHA-256 hash; a Vue 3 web app on Amplify Hosting. |
| AI | Amazon Bedrock, behind a Bedrock Guardrail, with a token cap on every call. The Checker uses Claude Opus 4.6 and the Writer uses Amazon Nova Lite. Matching is done in code, not by a model. |
| Trust | Each alert has a public receipt signed with ECDSA P-256 in KMS. The receipt names the notice and the product, never the household. `/verify/{hash}` checks it in the browser with WebCrypto. |
| Proof | 84 tests and 37 edge cases checked by ID, all passing; 7 browser journeys; a 20-pair golden set of real recalls; a real tube and four real medicine packs scanned on the live site. Every terminal picture below is a screenshot of a real terminal on the laptop RecallCheck was built on, with the command at the prompt; `make screenshots` takes them all again. |

## The story: one real recall

On 16 November 2026 Breckenridge Pharmaceutical began recalling one lot of **propranolol hydrochloride 60 mg extended-release capsules**, a beta blocker taken daily for blood pressure, angina and migraine prevention. The FDA classed it as a Class II recall on 2 December 2026 (enforcement report D-0194-2027). The reason: metal contamination identified as austenitic stainless steel. One lot, PK25110035, in 100-count bottles, NDC 51991-817-01, distributed nationwide.

The notice is precise. It names one package code and one lot, and it mentions related strengths and pack sizes in the same product family that are *not* recalled. A person checking by name alone ("I take propranolol") would worry about all of them. A person checking by hand would need to know that `51991-0817-01` on a pharmacy label and `51991-817-01` in the notice are the same code.

RecallCheck uses this recall, saved exactly as the FDA published it in `amplify/functions/shared/__fixtures__/openfda-D-0194-2027.json`, as the case everything is built around. It is the recall behind the live [recall page](https://main.d3nvjgcuue3k65.amplifyapp.com/recall/sample) and the sample receipt.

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

A counter for a small pharmacy, at [`/pharmacy`](https://main.d3nvjgcuue3k65.amplifyapp.com/pharmacy), for two rule sets:

- **United States (DSCSA).** Each pack's GS1 DataMatrix gives its GTIN, serial, lot and expiry. Receiving and dispensing are recorded as EPCIS 2.0 events, the standard the Drug Supply Chain Security Act uses for package-level tracing. A bottle barcode with no serial is refused, and so is a second receipt of the same pack.
- **European Union (Falsified Medicines Directive).** Every pack is verified against a national medicines verification system on receipt and decommissioned on supply, following Delegated Regulation (EU) 2016/161. RecallCheck uses a mock of the Irish system (IMVS) with synthetic packs under the GS1 prefix 952, which GS1 reserves for examples. Unknown serials, a lot or expiry that differs from the manufacturer's upload, a pack already supplied elsewhere and an expired pack all raise an alert. An undo is allowed only at the same pharmacy within ten days (240 hours).

Both rule sets refuse to dispense a pack from a recalled lot, while still letting it be received and destroyed. The recall tracer finds every pack of a recalled lot in stock and quarantines them in one step, and every movement can be downloaded as an EPCIS 2.0 JSON-LD document. Stock is checked before the national system is called, so a refused move changes neither.

Pharmacy mode runs in the browser on synthetic packs today; a cloud-backed stock ledger with a pharmacist role is listed under [Not built yet](#not-built-yet).

## Platforms and what RecallCheck builds on each

| Platform | What RecallCheck builds there | Why this one |
| --- | --- | --- |
| AWS Amplify Gen 2 | The whole backend as TypeScript in `amplify/`: Auth, Data, Functions, and custom CDK for everything else. | The hackathon asks for an Amplify front end on the free tier. Gen 2 also gives scheduled functions and custom CDK, which the agent pipeline needs. |
| AWS Amplify Hosting | The Vue app at the public URL, with security headers (HSTS, `nosniff`, `X-Frame-Options: DENY`, a referrer policy, camera allowed only for the page itself) and a rewrite that serves the public key at `/.well-known/jwks.json`. | One service for the site and its backend, in the same Region and account. |
| Amazon Cognito | Email sign-in, optional authenticator-app MFA, email-only account recovery, a 12-character password policy, no guest identities. | Amplify Auth is Cognito; owner rules in the data model come from the signed-in identity. |
| AWS AppSync and DynamoDB | `Household`, `Medicine`, `Alert` and `CaregiverConsent`, with owner and caregiver rules and point-in-time recovery on every table. | Live subscriptions push a new alert to the open app without polling. |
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
  <img alt="RecallCheck on AWS in eu-north-1 (Stockholm). A person reaches the Vue app on Amplify Hosting, signs in with Cognito and reads data through AppSync and DynamoDB. openFDA, Health Canada and the EMA feed the Watchers; the Writer notifies the Notifier, which emails through Resend; Watcher, Matcher, Checker, Signer and Writer Lambdas pass events on an EventBridge bus. The Watcher archives notices in S3, the nightly Recall replays them, the Checker calls Claude Opus 4.6 and the Writer Nova Lite on Bedrock, the Signer signs with KMS and writes receipts to DynamoDB and alerts through AppSync. Anyone can verify a receipt through the public API, which reads the receipts table and the public key." src=".github/readme/00-architecture/architecture.png">
</picture>

Drawn with the stack-diagram skill from `.github/readme/00-architecture/architecture.src.html`, using AWS Architecture Icons and Lucide. The three Watchers share one box: each reads one regulator and emits the same `RecallNotice.v1` event.

Events carry identifiers and hashes only: a notice hash, a medicine ID, a household ID, a verdict. No notice text and nothing about a person travels on the bus. An agent that needs the notice reads it from the archive by its hash.

### One recall, end to end

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/00-end-to-end/end-to-end-dark.png">
  <img alt="One recall, end to end, in eu-north-1. 1: openFDA sends an enforcement record to the Watcher. 2: the Watcher archives it in Amazon S3 under its SHA-256. 3: it emits RecallNotice to the Matcher, which 4 checks product code and lot against saved packs in DynamoDB and 5 emits a hypothesis to the Checker, which 6 asks Claude Opus 4.6 on Amazon Bedrock for a second opinion and 7 passes the checked match to the Signer. The Signer 8 signs with AWS KMS, 9 writes the receipt to DynamoDB, 10 creates the alert in AWS AppSync and 11 hands off to the Writer, which 12 drafts and checks the message with Nova Lite and 13 writes it to the alert. 14: the person sees the live alert in the Vue app on Amplify Hosting, and 15 verifies it in the browser through the public API, which reads the receipt and the public key." src=".github/readme/00-end-to-end/end-to-end.png">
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

Two more model calls are configured in `amplify/functions/shared/bedrock.ts` but not used: Nova Micro for the Watcher and Nova Pro for matching names. Today a medicine saved by name becomes a `name_candidate` that the Checker reviews.

### Data and who can see it

| Model | Holds | Owner | Caregivers named on it | Pipeline functions |
| --- | --- | --- | --- | --- |
| `Household` | An optional nickname ("Mum"), market, caregiver list, email preference | Everything | Read | The Notifier reads the email preference |
| `Medicine` | Market, code system, product code, lot, optional typed name | Everything | Read and update | The Matcher and Checker read the code, lot and market fields only |
| `Alert` | Notice hash, receipt hash, verdict, the Checker's stance and reason, the message and its status | Read, update, delete | Read | The Signer and Writer create and update alerts |
| `CaregiverConsent` | Which caregiver may see which household, when granted, when revoked | Everything | Read and delete (a caregiver can leave) | None |

Notices and receipts are public and are not stored in AppSync. Nobody can read another household's rows.

### Where it runs

Everything runs in **eu-north-1 (Stockholm)**, and Bedrock calls use EU cross-Region inference profiles, which stay inside EU Regions. The AWS account belongs to an AWS Organization whose service control policy allows that Region only. For a real launch, US and Canadian households' data would live in a US or Canadian Region. This demo stores only synthetic users, so all three markets' demo data sits in the EU, and the decision is recorded rather than hidden.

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
| Amplify Gen 2 over Gen 3 | Gen 2 supports scheduled functions and custom CDK on the free tier; the Watchers and the nightly Recall need both. |
| Barcode reading in the browser | The pack photo is decoded on the device with a WebAssembly reader, so the picture never leaves the phone. |

## Testing

| Command | What it proves |
| --- | --- |
| `make test-all` | Lint, type checks, every test, the edge-case table and the evaluation, exactly as CI runs them on every pull request, after a guards job: forbidden files, no AI attribution in commit messages, gitleaks. `make help` lists every command. |
| `npm run test:backend` | 84 tests in 10 files: NDC parsing, all three feeds, every matcher rule, every claim check, the Writer graph, receipt signatures verified with WebCrypto, the alert email and when it may be sent, GS1 barcodes, where the scan frame locks onto a code, the FMD rules and the pharmacy counter. |
| `make test-edge` | Every edge-case test by ID, as a table. Fails if any is red. |
| `npm run test:e2e` | 7 browser journeys in Chromium: the home page, with and without reduced motion, the recall page by button and by barcode photo, the verify page's refusal, and pharmacy mode in the US and the EU. |
| `npm run eval` | The golden set: 20 real recall and medicine pairs, answers written before any run, scored against `evals/thresholds.json`. Exits non-zero below a threshold. |
| `npx tsx scripts/pipeline-demo.ts notice\|match\|write\|sign` | The real pipeline code run offline against recall D-0194-2027 and seven synthetic saved medicines, one stage at a time. No AWS account and no model needed. |

### Edge cases with a test

All 37 pass (`make test-edge`).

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
| EC-FEED-001 | A Canadian recall with lots split by line breaks, and two DINs | Every lot and both DINs are read |
| EC-FEED-002 | Health Canada records that are not drug recalls, or have no hazard class | Skipped |
| EC-FEED-003 | Two Canadian lots in one table cell, separated only by spaces | Both lots are read, and a pack from either one matches |
| EC-FEED-004 | An FDA recall not yet classified, so it has no recall number | Named by its FDA event, with a link that finds it |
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
| EC-SCAN-001 | A non-US product barcode that starts with 3, the digit US drug barcodes start with (read from a real tube) | Never taken for a US NDC |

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
| Matcher with Checker | Not run yet | | | |

The first run found two real faults. The olmesartan recall D-0077-2027 lists its lots per pack as "Lot #: a) 12251163A ...; b) 12251163B", and the parser read only the first, so a person holding the recalled 90-count bottle would have had no alert (fixed, EC-MATCH-007). Two medicines saved by name with a strength the notice does not list ("propranolol 10 mg" against a 60 mg recall) were flagged (fixed, EC-MATCH-008). The one remaining miss, G08, is a 30-count bottle saved with the 90-count bottle's lot: the Matcher alerts where a person should check, because it pools the lots of every pack in a notice. It errs on the safe side and is recorded as a known gap.

### Checked against the live FDA, 14 December 2026

The notice archive in the deployed account was compared with the regulators' live data. All 29 stored notices (20 FDA, 6 Health Canada, 3 EMA) are stored under the SHA-256 of the record exactly as the regulator published it, and all 29 fingerprints recompute. 19 of the 20 FDA notices match openFDA today on firm, class and reason; the 20th is a real recall the FDA has not yet classified, so it has no recall number to look up.

The comparison found three parsing faults that the golden set had missed, each of which could have hidden a recalled lot:

- A Leesar succinylcholine recall lists three lots, each with its own beyond-use date. The parser kept the first lot and read the year "2026" as a lot, so packs from the other two lots would have had no alert (fixed, EC-MATCH-009).
- Health Canada's Taro-Candesartan recall puts two lots in one table cell, "PTG5442A  PTG5443A". They were stored as one lot, so neither would ever match (fixed, EC-FEED-003).
- The unclassified FDA recall had an empty name and a link that found nothing (fixed, EC-FEED-004).

The Matcher is deterministic, so one run is enough. The five runs per design apply to the Checker, whose model can answer differently each time.

### Scanned from a real pack, 15 December 2026

Until this test the camera reader had only read barcodes RecallCheck draws itself. To try it on a barcode nobody made for it, Fiona photographed a sunscreen tube from her own cupboard: a real shop product with a 13-digit line barcode. The photo was given to Chromium as its camera (Chromium's test camera, `--use-file-for-fake-video-capture`), so the run can be repeated exactly, and the live recall page was asked to scan it. The tube's label is blurred to keep its brand out of the pictures; the barcode is untouched.

![The live recall page's camera, the moment it reads a real tube: the frame has locked onto the whole barcode, its corners green, and the hint says Read](.github/readme/10-live-site/07-real-scan-camera.jpg)

![The answer, a moment later: "This recall does not name that product", with the code it read, GTIN 03337875761123](.github/readme/10-live-site/08-real-scan-result-desktop.jpg)

What it found:

- **The real barcode was read on the device.** The browser read the tube as GTIN 03337875761123 and the page printed that code under the buttons, so a person can compare it with the pack.
- **The answer was right, with no false alarm.** "This recall does not name that product": the recall is for one propranolol bottle, and a sunscreen is not a medicine.
- **A trap the synthetic codes could never have shown.** The tube's barcode starts with a 3, and on a US UPC-A barcode a leading 3 marks a drug carrying its NDC. A reader that looked only at that digit would take this tube for a US medicine. RecallCheck checks the US drug prefix in the 14-digit form (the second and third digits must be "03"); this tube's are "33", a prefix GS1 issues outside the US. The tube is now edge case EC-SCAN-001, and that test fails if the check is ever loosened to the single digit (tried, and it does).
- **The picture was not uploaded.** Every network request from pressing "Scan with camera" to three seconds after the answer was recorded: 13, all `GET`s to the site itself, none with a body. The only ones the scan caused were the barcode reader's own WebAssembly and script files.
- **The square frame was too small for a line barcode, so the frame changed.** On the first take the tube's 13-digit barcode ran past both sides of the square frame, which is sized for the DataMatrix, and looked cut off. The frame is now twice as wide as it is tall, so either code fits, and when the reader decodes a code the frame locks onto that code's own corners (wide for a line barcode, square for a DataMatrix), turns green and says "Read" before the answer appears. The reader only learns a code's shape when it decodes it, which is why the frame waits in the wide shape until then.
- **The reader looks at the whole camera picture, not only the frame on screen.** While recording the demo video, a barcode at the edge of the view was read before it reached the frame. With one pack that does no harm; with two packs in view it could read the other one. The lock-on shows which code was read, the code is printed under the buttons, and limiting the reader to the frame is listed under [Not built yet](#not-built-yet).

### Four real medicines, 15 December 2026

The tube is not a medicine, so Fiona then photographed four medicine packs from home with her phone: a 0.2% chlorhexidine mouthwash made in India, a box of montelukast 10 mg and rupatadine 10 mg tablets made in India for a chemist in Nairobi, bismuth subgallate suppositories with a South African label, and a nasal spray with an Indian barcode, photographed on the side that shows only the dosing. Each photo was uploaded as it was taken (sideways or upside down, 12,000 by 9,000 pixels, nothing cropped) through "Upload a photo" on the live site: first on the recall page, then in pharmacy mode. In the pictures the brand names are blurred and everything else is as photographed; underneath each pack is its barcode, untouched.

![Four real medicine packs, brand names blurred: a mouthwash bottle, a tablet box, a box of suppositories and a nasal spray box, each with a close-up of its 13-digit barcode underneath](.github/readme/10-live-site/09-real-packs.jpg)

| Pack | Code the site read | Recall page | Pharmacy mode | In the FDA's recall data (openFDA, 15 December 2026) |
| --- | --- | --- | --- | --- |
| Chlorhexidine gluconate 0.2% mouthwash, made in India | GTIN 08902281311016 | "This recall does not name that product." | Refused: "This code has no serial number." | 34 recalls of chlorhexidine oral rinses, among them the 2020 Paroex recall for Burkholderia contamination (D-0103-2021, Class I); all are US 0.12% rinses, none this pack |
| Montelukast 10 mg + rupatadine 10 mg tablets, made in India, sold in Kenya | GTIN 08906078109992 | "This recall does not name that product." | Refused: "This code has no serial number." | 14 montelukast recalls from 13 US firms; none for this combination, which is not sold in the US; none for rupatadine |
| Bismuth subgallate suppositories, South African label | GTIN 05010724533918 | "This recall does not name that product." | Refused: "This code has no serial number." | None for bismuth subgallate |
| Nasal spray, Indian barcode (the photographed side shows dosing only) | GTIN 08904091132782 | "This recall does not name that product." | Refused: "This code has no serial number." | Not searched: the medicine's name is not on the side photographed |

The tablet box was also scanned with "Scan with camera", with its photo given to the browser as the camera, as with the tube. The frame locked onto the barcode in its wide shape, read GTIN 08906078109992, and the page gave the same answer.

![The live recall page's camera on the real tablet box, its brand blurred: the frame has locked onto the box's line barcode, 8 906078 109992, its corners green, and the hint says Read](.github/readme/10-live-site/12-real-pack-scan-camera.jpg)

![The answer after the camera scan: "This recall does not name that product", with the code it read, GTIN 08906078109992](.github/readme/10-live-site/13-real-pack-scan-result.jpg)

The nasal spray, uploaded the same way: the recall page read GTIN 08904091132782 and said the recall does not name it, and pharmacy mode refused it for having no serial number.

![The nasal spray's two answers on the live site: the recall page says "This recall does not name that product" under "Scanned GTIN 08904091132782", and pharmacy mode says "This code has no serial number", GTIN 08904091132782](.github/readme/10-live-site/15-real-spray-result.jpg)

![Pharmacy mode after the mouthwash's photo was uploaded: "This code has no serial number. Scan the square 2D code. Tracing each pack needs its serial, which the line barcode does not carry." GTIN 08902281311016](.github/readme/10-live-site/11-real-pack-pharmacy.jpg)

What it found:

- **Every barcode was read from an ordinary phone photo.** Four of four, from the full photo, whichever way up the pack was; each GTIN matches the digits printed on the pack.
- **Matching names would have raised two false alarms; matching codes raised none.** Montelukast and chlorhexidine are both in the FDA's recall data, but for US packs from other makers, in another strength or another combination. A checker that matched on the medicine's name would have warned about the tablets and the mouthwash. RecallCheck matches the product code and lot first, so neither pack is named, which is right.
- **None was taken for a US medicine.** The prefixes are 890 (GS1 India) and 50 (GS1 UK), not the US drug prefix 03.
- **Pharmacy mode refuses a line barcode, as it should.** Tracing a pack through receiving, dispensing and a recall needs the pack's own serial number, which only the square 2D code carries. All four packs have only the line barcode, so the counter asks for the 2D code instead of booking a pack it could never trace.
- **The EU check refuses them for the same reason.** Fiona's sunscreen tube from the first test carries a French barcode (GS1 prefix 333, GS1 France), so all five real packs were also uploaded in pharmacy mode for Ireland, where each pack is checked for falsification under the Falsified Medicines Directive. All five got "This code has no serial number." The falsification check looks up a pack's own serial number in the national verification system, and a line barcode has none, so there is nothing to check. Prescription medicines sold in the EU carry the square 2D code for exactly this reason; none of these packs was made for the EU market, and the tube is not a medicine. The falsified medicine alert itself is shown with the synthetic pack EUSYN9999 in "10. Pharmacy mode" below.

  ![Pharmacy mode with Ireland selected (EU FMD verification) and Receive chosen, after the French sunscreen tube's photo was uploaded: "This code has no serial number. Scan the square 2D code. Tracing each pack needs its serial, which the line barcode does not carry." GTIN 03337875761123](.github/readme/10-live-site/14-real-tube-eu-pharmacy.jpg)

- **No photo left the browser.** Across the thirteen uploads, no request carried any data: the photos were decoded on the device.
- **These packs come from markets RecallCheck does not watch yet.** It reads recalls from the FDA, Health Canada and the EMA. For packs sold in Kenya, India and South Africa the recalls that matter would come from the Pharmacy and Poisons Board, the CDSCO and SAHPRA; those feeds are listed under [Not built yet](#not-built-yet).

## What it costs to run

| Item | Measured |
| --- | --- |
| Amazon Bedrock | $0.00 so far, read from the AWS Budgets alarm on 12 December 2026. Budgets updates a few times a day, so the first model calls may not show yet. |
| Budget alarm | $5 a month on Bedrock, emailing at 50% and 90% of actual spend and at a 100% forecast (`make budget`). |
| Everything else | Lambda, EventBridge, DynamoDB, AppSync, S3, Cognito and Amplify Hosting at this demo's traffic; the full month's bill will be read from Cost Explorer and added here. |

Each model call has a token cap: 300 for the Checker and 450 for the Writer. The Watchers and the Matcher call no model, so a recall that matches nobody costs no model tokens at all.

## Hackathon requirements, with the evidence

| Requirement | Where to see it |
| --- | --- |
| A web app with an AWS Amplify front end, on the free tier | The Vue app on Amplify Hosting and the Amplify Gen 2 backend in `amplify/`. Screenshot: [step 09](#how-this-was-built). |
| Live at a public URL during judging | https://main.d3nvjgcuue3k65.amplifyapp.com |
| The Amplify skill installed in the AWS Agent Toolkit and used to build the app | The toolkit's own `aws agent-toolkit list-installed-skills` lists `aws-amplify` (v3) as installed for Claude Code, the coding agent used to build RecallCheck. `python3 scripts/amplify-skill-proof.py used` reads the build's own session logs: 13 uses, from scaffolding to hosting. Screenshots: [step 09](#how-this-was-built). |
| A public GitHub repository with a README | This repository, MIT licence |
| A demo video under three minutes | https://youtu.be/CyUOMrFnI3M (2 min 49 s) |
| A Builder Center article of at least 500 words | To come |
| One category tag | `#social-good` |

## Repository layout

```
amplify/
  backend.ts              defineBackend, plus custom CDK: bus, archive, receipts, KMS key, Guardrail, grants
  auth/resource.ts        Cognito: email sign-in, optional TOTP MFA
  data/resource.ts        Household, Medicine, Alert, CaregiverConsent and their rules
  functions/
    shared/               notice and NDC parsing, matching, claim checks, receipts, events, archive, Bedrock, email, FMD rules
      feeds/              openfda.ts, healthcanada.ts, ema.ts: each regulator's data to a RecallNotice
      __fixtures__/       real recalls from all three regulators, stored as published
    watcher/ matcher/ checker/ signer/ writer/ notifier/ recall/ public-api/
                          one Lambda each: resource.ts (Amplify definition) and handler.ts
src/
  views/                  home, recall, verify, pharmacy, and the signed-in app
  components/             the medicine desk, barcode scanner, receipt card, pack diagram
  lib/                    GS1 barcodes, pack checks, receipt verification, the pharmacy counter
e2e/                      Playwright journeys
evals/                    the golden set, thresholds, runner and results
scripts/
  publish-site.sh         builds the app and publishes it to Amplify Hosting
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
make deploy                                   # a personal cloud sandbox (needs `aws login`)
make site                                     # build and publish the web app to Amplify Hosting
```

The Notifier's email key is stored in Parameter Store with `make email-key`, which reads it from your terminal without echoing it. The budget alarm's address comes from `BUDGET_ALERT_EMAIL` or your git config, never from the repository.

## How this was built

Each step has its screenshots under `.github/readme/<step>/`. Every terminal picture is a screenshot of a real terminal window on the laptop RecallCheck was built on, taken by `scripts/readme-shots.sh`: it opens the window, runs the command shown at the prompt and photographs the screen, so each picture can be taken again and checked. Open the steps you want to read.

<details>
<summary><strong>01. Repository, guards and history</strong>: pre-commit, the commit message policy, Conventional Commits, pull requests</summary>

The repository started from the Vue 3 and Amplify Gen 2 templates. Two guards run on every commit. The forbidden-files guard refuses any tracked file that should be ignored or that could hold a secret (`amplify_outputs.json`, `.env` files, keys). The commit message policy refuses any line that credits an AI tool as an author, so the history lists its owner only.

![pre-commit run on every file: the forbidden-files guard passes](.github/readme/01-repo/01-pre-commit.jpg)

![The commit-msg hook shown a message with a Co-Authored-By line: it names the line and refuses the commit](.github/readme/01-repo/02-commit-policy-refuses.jpg)

The work is committed in small Conventional Commits on `feat/`, `fix/`, `docs/` and `ci/` branches, and reaches `develop` only through a pull request, squash-merged.

![git log of develop: the scaffold on main, then ten squash-merged pull requests, from the pipeline domain core to hosting, pharmacy mode, the Amplify skill proof, the Canadian and EU markets and the hackathon README](.github/readme/01-repo/03-git-history.jpg)

![Pull request 1 read from the GitHub API](.github/readme/01-repo/04-pull-request.jpg)

</details>

<details>
<summary><strong>02. Backend foundation</strong>: Cognito, the data model, the bus, the archive, KMS, the Guardrail and the budget alarm</summary>

Everything is defined in TypeScript in `amplify/`. Amplify's own definitions cover Auth (`defineAuth`), Data (`defineData`) and the functions (`defineFunction`). Everything Amplify does not offer is custom CDK in `amplify/backend.ts`: the EventBridge bus and its routes with a dead-letter queue, the versioned S3 notice archive, the receipts table, the KMS P-256 signing key, and the Bedrock Guardrail and its pinned version. The AWS Budgets alarm is created by `make budget`, because Budgets is a global API.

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

RecallCheck was built with Claude Code as the coding agent, which the Agent Toolkit for AWS supports. The toolkit installed the `aws-amplify` skill for Claude Code: its own `aws agent-toolkit list-installed-skills` command lists it, and `get-skill-metadata` gives the same version, v3, as the installed copy. `scripts/amplify-skill-proof.py used` then reads the build's session logs and lists every time the skill was loaded or one of its reference pages was read. The note beside each read, naming what it shaped in this repository, is written by hand in the script. It leaves out its own log-reading commands, so the count is not inflated.

![On the build laptop, the Agent Toolkit's own commands: list-installed-skills shows aws-amplify installed for Claude Code, get-skill-metadata shows version v3 in the aws-core category, and the installed copy's metadata file also says v3](.github/readme/09-amplify-skill/01-installed.jpg)

![Thirteen uses of the skill from the session logs: loaded at 05:48 UTC on 12 December 2026, then the Gen 2 references for scaffolding, auth, custom CDK, the data schema, functions and relationships, and the hosting reference on 12 and 14 December](.github/readme/09-amplify-skill/02-used.jpg)

The site is published to Amplify Hosting by `make site`, which builds the app, zips it and starts a deployment. The hosting reference recommends connecting the GitHub repository so each push deploys; that needs the repository owner to authorise Amplify on GitHub, and is listed under [Not built yet](#not-built-yet).

![The Amplify Hosting app read from the AWS API, then the live recall page's response headers: HTTPS, HSTS and X-Frame-Options](.github/readme/09-amplify-skill/03-hosting.jpg)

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

`node scripts/site-shots.mjs` opens the public URL in a fresh, signed-out browser, with "reduce motion" on, and takes each picture after the page has given its answer: the recall page has said whether the pack is named, the receipt has been checked in the browser, the pharmacy counter has returned its verdict. Anyone can rerun it against the live site. The two real-scan pictures were taken the same way, with Fiona's photo of the tube given to the browser as its camera; that photo is not in the repository, and the test is written up under [Evaluation](#scanned-from-a-real-pack-15-december-2026).

![The home page on the live site, with the synthetic data banner](.github/readme/10-live-site/01-home-desktop.jpg)

![The real FDA recall D-0194-2027: the sample pack's lot is named, so the page says so and sends the reader to their pharmacist](.github/readme/10-live-site/02-recall-affected-desktop.jpg)

![Pharmacy mode in the US: a pack from the recalled lot is received, then refused at the dispense step](.github/readme/10-live-site/04-pharmacy-us-recalled-desktop.jpg)

![Pharmacy mode in Ireland: a serial the national system has never seen raises a possible falsified medicine alert](.github/readme/10-live-site/05-pharmacy-eu-falsified-desktop.jpg)

![A real tube read through the camera on the recall page: its label is blurred and the frame has locked onto its barcode](.github/readme/10-live-site/07-real-scan-desktop.jpg)

![Four real medicine packs, brand names blurred, each with a close-up of its barcode](.github/readme/10-live-site/09-real-packs.jpg)

<p>
<img src=".github/readme/10-live-site/02-recall-affected-phone.jpg" width="250" alt="On a phone: the recall page says the pack is named in the recall">
<img src=".github/readme/10-live-site/03-receipt-verified-phone.jpg" width="250" alt="On a phone: the alert receipt is checked in the browser and shown as genuine">
<img src=".github/readme/10-live-site/04-pharmacy-us-recalled-phone.jpg" width="250" alt="On a phone: the pharmacy counter refuses to dispense a recalled pack">
</p>

<p>
<img src=".github/readme/10-live-site/07-real-scan-phone.jpg" width="250" alt="On a phone: the frame locks onto a real tube's barcode as it is read, corners green, and says Read">
<img src=".github/readme/10-live-site/08-real-scan-result-phone.jpg" width="250" alt="On a phone: the page says this recall does not name that product, and shows the code it read, GTIN 03337875761123">
</p>

The four real medicine packs and the French tube, as written up under [Evaluation](#four-real-medicines-15-december-2026): the tablet box read by camera and its answer, the nasal spray's two answers, the mouthwash refused in pharmacy mode, and the tube refused in Ireland's falsification check.

<p>
<img src=".github/readme/10-live-site/12-real-pack-scan-camera.jpg" width="400" alt="The camera frame locked onto the real tablet box's barcode, corners green">
<img src=".github/readme/10-live-site/13-real-pack-scan-result.jpg" width="400" alt="This recall does not name that product, GTIN 08906078109992">
</p>

<p>
<img src=".github/readme/10-live-site/15-real-spray-result.jpg" width="400" alt="The nasal spray: not named in the recall, and refused in pharmacy mode for having no serial number, GTIN 08904091132782">
<img src=".github/readme/10-live-site/11-real-pack-pharmacy.jpg" width="400" alt="Pharmacy mode refuses the mouthwash: this code has no serial number, GTIN 08902281311016">
</p>

<p>
<img src=".github/readme/10-live-site/14-real-tube-eu-pharmacy.jpg" width="400" alt="Ireland pharmacy mode refuses the French tube: this code has no serial number, GTIN 03337875761123">
</p>

</details>

## Not built yet

- The Checker's evaluation, five runs with and without it. The first live alert, on 12 December 2026, recorded the Checker as `not_run`: Bedrock answered `ResourceNotFoundException` because the account's access to the Anthropic model was not yet granted, and the pipeline carried on as designed. Access is now granted, and a test call through the Guardrail on 14 December answered.
- Confirmed email delivery to a real inbox. The Notifier sends through Resend; the sending domain is not verified yet.
- Git-connected deploys on Amplify Hosting, so each push to `main` publishes the site.
- A cloud-backed pharmacy stock ledger with a pharmacist role, and a mock IMVS as a Lambda.
- Caregiver consent screens, export and deletion.
- A camera reader limited to the frame on screen. Today it reads any barcode in view, then locks the frame onto the code it read and shows that code.
- Recall feeds for Kenya (Pharmacy and Poisons Board), India (CDSCO) and South Africa (SAHPRA), where the four real medicine packs above were sold.
- The MCP server on Amazon Bedrock AgentCore Gateway (`check_recalls`, `get_recall_notice`, `verify_alert`, `my_alerts`).
- LangSmith tracing with identifiers masked.
- Australia and Ireland, until their regulators offer data for reuse.
- The Builder Center article.

## Branches and releases

`main` holds releases (merge commits only); `develop` is the default branch (squash merges); each piece of work has its own `feat/`, `fix/`, `docs/` or `ci/` branch and a pull request. Commit messages and pull request titles follow Conventional Commits.

## Licence

MIT. See [LICENSE](LICENSE). Recall notices are the regulators' public records, reused under the terms listed in [Three markets](#three-markets-from-the-regulators-own-open-data).
