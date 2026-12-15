#!/usr/bin/env bash
# Regenerates every terminal screenshot in .github/readme/ from live commands: bash scripts/readme-shots.sh
set -euo pipefail
cd "$(dirname "$0")/.."
out=.github/readme
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

shot() { # shot <dir/name> <title> <command...>
  local name=$1 title=$2; shift 2
  mkdir -p "$out/$(dirname "$name")"
  { echo "\$ $*"; echo; "$@" 2>&1 | sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' || true; } > "$tmp/shot.txt"
  python3 scripts/terminal-shot.py "$title" "$tmp/shot.txt" "$out/$name.jpg" >/dev/null
  echo "$out/$name.jpg"
}

refused_message() {
  printf 'feat: add the matcher\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' > "$tmp/msg"
  cat "$tmp/msg"; echo; if "$HOME/.config/git/hooks/commit-msg-policy.sh" "$tmp/msg"; then echo "accepted (wrong)"; else echo "refused, as it should be"; fi
}

pr_summary() {
  gh api repos/FionaMich/recallcheck/pulls/1 --jq '"#\(.number) \(.title)\n  \(.head.ref) -> \(.base.ref), draft: \(.draft), state: \(.state)\n  \(.commits) commits, \(.changed_files) files, +\(.additions) -\(.deletions)"'
  echo
  gh api 'repos/FionaMich/recallcheck/pulls/1/commits?per_page=100' --jq '.[] | "  \(.sha[0:7]) \(.commit.message | split("\n")[0])"'
}

hosting_proof() {
  aws amplify get-app --profile recallcheck --region eu-north-1 --app-id d3nvjgcuue3k65 --query 'app.{name:name,platform:platform,defaultDomain:defaultDomain,tags:tags,rewrites:length(customRules)}' --output yaml
  echo
  curl -sI https://main.d3nvjgcuue3k65.amplifyapp.com/recall/sample | grep -iE "^(HTTP|content-type|strict|x-frame|x-cache)"
}

toolkit_installed() {
  local at='aws agent-toolkit --profile recallcheck --region us-east-1'
  echo "\$ $at list-installed-skills --query \"skills[?name=='aws-amplify']\""
  $at list-installed-skills --query "skills[?name=='aws-amplify']" --output yaml | sed "s#$HOME#~#"
  echo
  echo "\$ $at get-skill-metadata --skill-name aws-amplify"
  $at get-skill-metadata --skill-name aws-amplify --query '{name:name,version:skillVersion,category:categories[0],files:length(files)}' --output table
  echo
  echo '$ cat ~/.claude/skills/aws-amplify/.aws-skill-metadata'
  cat "$HOME/.claude/skills/aws-amplify/.aws-skill-metadata"
}

watchers_live() {
  for m in us ca eu; do
    f=$(aws lambda list-functions --profile recallcheck --region eu-north-1 --query "Functions[?contains(FunctionName, 'watcher$m')].FunctionName | [0]" --output text)
    printf '%s  ' "$(echo $m | tr a-z A-Z)"
    aws lambda invoke --profile recallcheck --region eu-north-1 --function-name "$f" --cli-read-timeout 320 --payload '{}' --cli-binary-format raw-in-base64-out "$tmp/w.json" >/dev/null && cat "$tmp/w.json"; echo
  done
}

shot 01-repo/01-pre-commit "pre-commit: the forbidden-files guard on every file" pre-commit run --all-files
shot 01-repo/02-commit-policy-refuses "commit-msg hook refuses an AI attribution line" refused_message
shot 01-repo/03-git-history "git history: one Conventional Commit per piece" git log --oneline --graph -12 develop
shot 01-repo/04-pull-request "Pull request 1, read from the GitHub API" pr_summary
shot 03-watcher/01-notice-parsed "Watcher: openFDA D-0194-2027 parsed and hashed" npx tsx scripts/pipeline-demo.ts notice
shot 04-matcher/01-match-verdicts "Matcher: code and lot rules, no model" npx tsx scripts/pipeline-demo.ts match
shot 04-matcher/02-backend-tests "Backend tests with edge-case IDs" npx vitest run --config vitest.backend.config.ts --reporter=verbose
shot 05-signer/01-receipt-verified "Signer: ES256 receipt verified with WebCrypto" npx tsx scripts/pipeline-demo.ts sign
shot 06-writer/01-claim-checks "Writer: the model drafts, code decides" npx tsx scripts/pipeline-demo.ts write
shot 07-eval/01-golden-set "Golden set v1: Matcher alone against 20 real recall pairs" npx tsx evals/run.ts
shot 09-amplify-skill/01-installed "The AWS Amplify skill, installed by the AWS Agent Toolkit for Claude Code" toolkit_installed
shot 09-amplify-skill/02-used "Every load and read of the Amplify skill while building RecallCheck" python3 scripts/amplify-skill-proof.py used
shot 09-amplify-skill/03-hosting "RecallCheck on AWS Amplify Hosting" hosting_proof
shot 11-markets/01-watchers "Watchers for the US, Canada and the EU, run live" watchers_live
