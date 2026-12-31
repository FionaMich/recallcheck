#!/usr/bin/env bash
# Builds the web app for one environment of the Amplify Gen 3 app and publishes it, with the Node server that
# sends its security headers (hosting/server.mjs), the sign-in settings (amplify.jsonc) and any new migration.
#   scripts/publish-site.sh [profile] [preview|production]
# Publish to preview and check it before production: a migration cannot be rolled back.
set -euo pipefail
export AWS_PROFILE=${1:-recallcheck} AWS_REGION=eu-north-1 AWS_AMPLIFY_TELEMETRY=0
ENVIRONMENT=${2:-production}

[ -f amplify_outputs.json ] || { echo 'No amplify_outputs.json: run make deploy first.' >&2; exit 1; }
info() { aws amplifygen3 backend info --app recallcheck --env "$ENVIRONMENT" --query "$1" --output text; }
AMPLIFY_BACKEND_URL=$(info BackendUrl)
AMPLIFY_BACKEND_PUBLISHABLE_KEY=$(info PublishableKey)
export AMPLIFY_BACKEND_URL AMPLIFY_BACKEND_PUBLISHABLE_KEY
[[ $AMPLIFY_BACKEND_URL == https://* && ${#AMPLIFY_BACKEND_PUBLISHABLE_KEY} -gt 20 ]] || { echo "No backend address or key for $ENVIRONMENT." >&2; exit 1; }

# Only what is served goes in the package: no source, no node_modules, no local files. The system clears its temporary folder.
package=$(mktemp -d -t recallcheck-site.XXXXXX)
VITE_SAMPLE_RECEIPT=${VITE_SAMPLE_RECEIPT:-ac30c6746cc7b4ed35901cd98bfc3548b258572a845371473a485c98754fe860} npx vite build --outDir "$package/dist"
mkdir "$package/hosting"
cp hosting/server.mjs "$package/hosting/"
cp -r migrations amplify.jsonc "$package/"
echo '{"name":"recallcheck-site","private":true,"type":"module"}' >"$package/package.json"
cd "$package"
npx -y @aws-amplifygen3/adapter-nodejs@1.0.1 build --entrypoint hosting/server.mjs --no-trace
aws amplifygen3 deploy --prebuilt .amplify -e "$ENVIRONMENT"
