# "Ask the recalls" and the AWS Amplify skill

This is a written record of work done in a Claude cloud session on 30 December 2026, which the build laptop has no log of. A second review with the skill followed on the laptop the same day; that one is in the session logs that `scripts/amplify-skill-proof.py used` reads (see the end of this page).

- **Skill:** `aws-amplify`, version 3, from [aws/agent-toolkit-for-aws](https://github.com/aws/agent-toolkit-for-aws), `skills/core-skills/aws-amplify`, commit `64a93cc`.
- **Installed:** copied from that repository to `~/.claude/skills/aws-amplify` (the AWS CLI was not available there, so not through `aws agent-toolkit`).
- **Order of work:** the search and answer code was drafted first, without the skill. The Amplify parts were then checked against the skill and rebuilt where they differed.

## Files of the skill that were read

`SKILL.md`, then from `references/`: `gen2.md`, `gen2-functions.md`, `gen2-functions-apis.md`, `gen2-ai.md`, `gen2-cdk-geo-pubsub.md`, `gen2-frontend-config.md`, `gen2-hosting.md`, `gen2-sandbox-secrets.md`, `gen2-data-schema.md`, `gen2-data-client.md`.

## What changed because of it

| The skill says | Draft | Now |
| --- | --- | --- |
| Prefer `a.query()` / `a.mutation()` with `.handler()` for custom logic | A public Lambda function URL with CORS `*` | `askRecalls` and `rateAnswer` in `amplify/data/resource.ts` |
| `publicApiKey()` only for data meant to be public | No authorisation at all | An API key that reaches those two operations; every model keeps its owner rules |
| Call `generateClient<Schema>()` once, at module scope | `fetch` to a URL from the outputs | `src/lib/ask-client.ts` |
| Do not log request payloads; set log retention | Question not logged; logs kept for ever | `logging: { retention: '1 month' }` on both new functions |

## Already as the skill says

Both functions are in `defineBackend`, use a numeric `runtime`, join the `data` resource group, get access only through `grant*` calls on resource references, and pass values to the web app with `addOutput`.

## Where this differs, and why

- **No `a.generation()` or `a.conversation()`.** Generation takes only Claude models and returns one answer without our retrieval or sentence check; conversation needs a signed-in owner. This page is for visitors with no account.
- **Environment variables** are read through `process.env`, which the skill allows, so the shared modules also run in tests.
- **No AWS WAF** in front of the API, to stay on the free tier. The daily question limits cap what the model can cost.

## Second review, on the build laptop

The skill was loaded again on 30 December 2026 and four references were read against the code: `gen2-functions.md`, `gen2-functions-apis.md`, `gen2-data-schema.md` and `gen2-data-client.md`. The functions, custom operations, authorisation rules and client matched them. One thing changed: the `ask` function could read the whole notice bucket, and now reads only `index/*`, the part it uses (`amplify/backend.ts`).
