#!/usr/bin/env bash
# Subscribes an address to the alarm topic. AWS then emails a link that its owner must confirm. Idempotent.
# The address comes from BUDGET_ALERT_EMAIL or git config, never from the repository.
set -euo pipefail
PROFILE="${PROFILE:-recallcheck}"
EMAIL="${BUDGET_ALERT_EMAIL:-$(git config user.email)}"
aws=(aws sns --profile "$PROFILE" --region eu-north-1)

topic="$("${aws[@]}" list-topics --query "Topics[?ends_with(TopicArn, ':recallcheck-alarms')].TopicArn | [0]" --output text)"
[ "$topic" != None ] || { echo "No alarm topic yet: run make deploy first." >&2; exit 1; }
"${aws[@]}" subscribe --topic-arn "$topic" --protocol email --notification-endpoint "$EMAIL" >/dev/null
echo "Subscribed. Open the email from AWS Notifications and press Confirm subscription."
