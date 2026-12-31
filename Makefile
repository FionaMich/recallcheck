# The standard commands (same names in every portfolio repository). Run `make help` for the list.
SHELL := /bin/bash
.DEFAULT_GOAL := help
PROFILE ?= recallcheck
# The public site; the Notifier's email links point here.
export RECALLCHECK_SITE_URL ?= https://recallcheck.amplify.app

.PHONY: help install lint typecheck test test-edge test-access eval test-e2e screenshots deploy site budget alarm-email email-key destroy test-all index evaluate rollback-drill restore \
        up seed test-contract chaos load interview test-mcp cluster-up chain chain-bench

help: ## List the commands
	@grep -hE '^[a-z0-9 -]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-14s %s\n", $$1, $$2}'

install: ## Install the app's and the agent functions' dependencies
	npm ci
	npm ci --prefix amplify/functions

lint: ## oxlint and ESLint, without fixing
	npx oxlint .
	npx eslint .

typecheck: ## Type-check the Vue app and its tool configs
	npx vue-tsc --build

test: ## Backend tests in Node, component tests in jsdom
	npm run test:backend
	npx vitest run src

test-edge: ## Every edge-case test by ID, as a table; fails if any is red
	node scripts/edge-case-report.mjs

eval: ## The golden set against evals/thresholds.json
	npm run eval

test-e2e: ## Playwright journeys (needs the dev server and Playwright's browser)
	npx playwright test --trace off

screenshots: ## Take every README terminal screenshot again, in real terminal windows
	bash scripts/readme-shots.sh

GEN3 = aws amplifygen3 backend info --profile $(PROFILE) --region eu-north-1 --app recallcheck --env production --output text --query

deploy: ## Deploy the agents once, pointed at the live database (needs `aws login --profile $(PROFILE)`)
	set -e; RECALLCHECK_BACKEND_URL="$$($(GEN3) BackendUrl)"; RECALLCHECK_BACKEND_ARN="$$($(GEN3) BranchArn)"; \
	  export RECALLCHECK_BACKEND_URL RECALLCHECK_BACKEND_ARN; npx ampx sandbox --once --profile $(PROFILE)

site: ## Publish the web app, sign-in settings and new migrations to Amplify Gen 3 (ENV=preview to try them first)
	scripts/publish-site.sh $(PROFILE) $(or $(ENV),production)

test-access: ## Who can read and change what in the database (needs Docker and `aws amplifygen3 local run`)
	AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local node scripts/check-access.mjs

budget: ## Create or update the $$5 a month Bedrock budget alarm (Budgets is global, not in CloudFormation here)
	PROFILE=$(PROFILE) scripts/budget.sh

alarm-email: ## Email the Ask and Indexer alarms to BUDGET_ALERT_EMAIL or your git address (after deploy; confirm from the email)
	PROFILE=$(PROFILE) scripts/alarm-email.sh

email-key: ## Store the Resend API key in SSM for the Notifier (you paste it; it is never echoed or written to disk)
	@read -rsp 'Resend API key: ' KEY && echo && \
	  aws ssm put-parameter --profile $(PROFILE) --region eu-north-1 --name /recallcheck/resend-api-key --type SecureString --overwrite --value "$$KEY" >/dev/null && \
	  aws ssm add-tags-to-resource --profile $(PROFILE) --region eu-north-1 --resource-type Parameter --resource-id /recallcheck/resend-api-key --tags Key=project,Value=recallcheck && \
	  echo 'Stored. The Notifier reads it on its next email.'

destroy: ## Delete the personal Amplify sandbox
	npx ampx sandbox delete --profile $(PROFILE)

test-all: lint typecheck test test-edge eval ## Everything CI runs

up seed test-contract chaos load interview test-mcp: ## Not built yet (see the README, Not built yet)
	@echo "make $@: not built yet; see the README's Not built yet list."

cluster-up chain chain-bench: ## Not part of RecallCheck (no cluster, no ledger)
	@echo "make $@: not part of RecallCheck, which runs on serverless AWS and stores no ledger."

index: ## Index every archived notice for "Ask the recalls" (after deploy)
	aws lambda invoke --profile recallcheck --region eu-north-1 --cli-binary-format raw-in-base64-out --cli-read-timeout 310 \
	  --function-name "$$(aws lambda list-functions --profile recallcheck --region eu-north-1 --query "Functions[?contains(FunctionName,'indexer')].FunctionName | [0]" --output text)" \
	  --payload '{"backfill":true}' /dev/stdout

# Prints the function's reply only.
EVALUATOR = @out=$$(mktemp) && aws lambda invoke --profile $(PROFILE) --region eu-north-1 --cli-binary-format raw-in-base64-out --cli-read-timeout 610 \
	  --function-name "$$(aws lambda list-functions --profile $(PROFILE) --region eu-north-1 --query "Functions[?contains(FunctionName,'evaluator')].FunctionName | [0]" --output text)" \
	  --payload '$(1)' "$$out" >/dev/null && python3 -m json.tool "$$out"

evaluate: ## Run the nightly evaluation of the Ask page now, on the live system
	$(call EVALUATOR,{})

rollback-drill: ## Rehearse the rollback on the live system: treat the current release as failing (then run make restore)
	$(call EVALUATOR,{"drill":true})

restore: ## Put the current prompt and model back after a rollback or a drill
	$(call EVALUATOR,{"restore":true})
