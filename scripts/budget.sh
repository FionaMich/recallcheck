#!/usr/bin/env bash
# Creates (or updates) the $5 a month Amazon Bedrock budget alarm for RecallCheck. Idempotent.
# Budgets is a global API; CloudFormation in eu-north-1 cannot create it, so it lives here.
# The alert address comes from BUDGET_ALERT_EMAIL or git config, never from the repository.
set -euo pipefail
PROFILE="${PROFILE:-recallcheck}"
EMAIL="${BUDGET_ALERT_EMAIL:-$(git config user.email)}"
NAME="recallcheck-bedrock"
ACCOUNT="$(aws sts get-caller-identity --profile "$PROFILE" --query Account --output text)"

budget='{"BudgetName":"'"$NAME"'","BudgetType":"COST","TimeUnit":"MONTHLY","BudgetLimit":{"Amount":"5","Unit":"USD"},"CostFilters":{"Service":["Amazon Bedrock"]}}'

if aws budgets describe-budget --profile "$PROFILE" --account-id "$ACCOUNT" --budget-name "$NAME" >/dev/null 2>&1; then
  aws budgets update-budget --profile "$PROFILE" --account-id "$ACCOUNT" --new-budget "$budget"
  echo "Updated budget $NAME"
  exit 0
fi

notes=()
for t in 50 90 100; do
  type=ACTUAL; [ "$t" = 100 ] && type=FORECASTED
  notes+=('{"Notification":{"NotificationType":"'"$type"'","ComparisonOperator":"GREATER_THAN","Threshold":'"$t"',"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"'"$EMAIL"'"}]}')
done
aws budgets create-budget --profile "$PROFILE" --account-id "$ACCOUNT" --budget "$budget" \
  --notifications-with-subscribers "[$(IFS=,; echo "${notes[*]}")]"
aws budgets tag-resource --profile "$PROFILE" --resource-arn "arn:aws:budgets::$ACCOUNT:budget/$NAME" \
  --resource-tags Key=project,Value=recallcheck 2>/dev/null || true
echo "Created budget $NAME with alerts at 50%, 90% and a 100% forecast"
