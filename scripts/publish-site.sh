#!/usr/bin/env bash
# Builds the Vue app against the deployed backend (amplify_outputs.json) and publishes it to the
# Amplify Hosting app as a manual deployment. shortcut: manual zip deploys, until the GitHub
# repository is connected in the Amplify console (that needs Fiona's GitHub authorisation).
set -euo pipefail
PROFILE=${1:-recallcheck}
APP_ID=${AMPLIFY_APP_ID:-d3nvjgcuue3k65}
BRANCH=main
aws=(aws --profile "$PROFILE" --region eu-north-1 amplify)

[ -f amplify_outputs.json ] || { echo 'No amplify_outputs.json: run make deploy first.' >&2; exit 1; }
rm -rf dist
VITE_SAMPLE_RECEIPT=${VITE_SAMPLE_RECEIPT:-ac30c6746cc7b4ed35901cd98bfc3548b258572a845371473a485c98754fe860} npx vite build
zip_file=$(mktemp --suffix .zip)
trap 'rm -f "$zip_file"' EXIT
rm -f "$zip_file" && (cd dist && zip -qr "$zip_file" .)

read -r job url < <("${aws[@]}" create-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --query '[jobId,zipUploadUrl]' --output text)
curl -sf -X PUT -H 'Content-Type: application/zip' --upload-file "$zip_file" "$url"
"${aws[@]}" start-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$job" >/dev/null
for _ in $(seq 1 60); do
  status=$("${aws[@]}" get-job --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$job" --query 'job.summary.status' --output text)
  case $status in SUCCEED) echo "Published: https://$BRANCH.$APP_ID.amplifyapp.com"; exit 0 ;; FAILED | CANCELLED) echo "Deployment $job $status" >&2; exit 1 ;; esac
  sleep 5
done
echo "Deployment $job still running" >&2; exit 1
