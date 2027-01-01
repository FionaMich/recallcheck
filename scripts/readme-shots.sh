#!/usr/bin/env bash
# Takes every terminal screenshot in .github/readme/ on this machine: bash scripts/readme-shots.sh [name filter]
# Each shot opens a real, maximised terminal window (Ptyxis, GNOME), types the commands after the
# user's own prompt, runs them, photographs the screen and closes that window.
set -euo pipefail
cd "$(dirname "$0")/.."
out=.github/readme
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
only=${1:-}

shot() { # shot <dir/name> <command>...
  local name=$1; shift
  [[ $name == *"$only"* ]] || return 0
  rm -f "$tmp/done"
  {
    echo 'source ~/.bashrc'
    echo 'unset HISTFILE'
    printf 'cd %q\n' "$PWD"
    echo 'clear'
    echo '__p() { local p="${PS1@P}"; p="${p//$'"'"'\001'"'"'/}"; p="${p//$'"'"'\002'"'"'/}"; printf "%s%s\n" "$p" "$1"; }'
    for c in "$@"; do printf '__p %q\n%s\n' "$c" "$c"; done
    printf 'touch %q\n' "$tmp/done"
  } > "$tmp/rc"
  ptyxis -s --new-window --maximize -d "$PWD" -x "bash --rcfile $tmp/rc -i" &
  local pid=$!
  until [ -e "$tmp/done" ]; do sleep 1; done
  sleep 2
  mkdir -p "$out/$(dirname "$name")"
  python3 scripts/screen-shot.py "$out/$name.jpg"
  kill "$pid" 2>/dev/null || true
}

toolkit='aws agent-toolkit --profile recallcheck --region us-east-1'
lambda='aws lambda --profile recallcheck --region eu-north-1'

shot 01-repo/01-pre-commit 'pre-commit run --all-files'
shot 01-repo/02-commit-policy-refuses \
  'msg=$(mktemp)' \
  "printf 'feat: add the matcher\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' > \"\$msg\"" \
  '~/.config/git/hooks/commit-msg-policy.sh "$msg"'
shot 01-repo/03-git-history 'git log --oneline --graph -12 develop'
shot 01-repo/04-pull-request \
  "gh api repos/FionaMich/recallcheck/pulls/1 --jq '\"#\\(.number) \\(.title)\\n  \\(.head.ref) -> \\(.base.ref), state: \\(.state)\\n  \\(.commits) commits, \\(.changed_files) files, +\\(.additions) -\\(.deletions)\"'" \
  "gh api 'repos/FionaMich/recallcheck/pulls/1/commits?per_page=100' --jq '.[] | \"  \\(.sha[0:7]) \\(.commit.message | split(\"\\n\")[0])\"'"
shot 03-watcher/01-notice-parsed 'npx tsx scripts/pipeline-demo.ts notice'
shot 04-matcher/01-match-verdicts 'npx tsx scripts/pipeline-demo.ts match'
shot 04-matcher/02-backend-tests \
  'npx vitest run --config vitest.backend.config.ts' \
  "node scripts/edge-case-report.mjs | grep -oE 'EC-[A-Z]+-[0-9]+ \\| [a-z]+|[0-9]+ edge cases.*' | paste - - - -"
shot 05-signer/01-receipt-verified 'npx tsx scripts/pipeline-demo.ts sign'
shot 06-writer/01-claim-checks 'npx tsx scripts/pipeline-demo.ts write'
shot 07-eval/01-golden-set 'npx tsx evals/run.ts'
shot 12-ask-the-recalls/01-alarms \
  "aws cloudwatch describe-alarms --profile recallcheck --region eu-north-1 --query 'MetricAlarms[].[AlarmName,StateValue,Threshold,length(AlarmActions)]' --output text | sed -E 's/.*-((Ask|Indexer|Evaluator|Answers)[A-Za-z]+)[0-9A-F]{8}-[^[:space:]]*/\1/' | column -t -N ALARM,STATE,THRESHOLD,EMAILS" \
  'npx tsx evals/rag/run.ts'
shot 12-ask-the-recalls/05-evaluation 'make evaluate' 'npx tsx scripts/ask-live.ts "Which capsules had metal contamination?"'
shot 12-ask-the-recalls/06-trace 'npx tsx scripts/ask-live.ts "Which capsules had metal contamination?"' 'sleep 20; scripts/show-trace.sh'
shot 09-amplify-skill/01-installed \
  "$toolkit list-installed-skills --query \"skills[?name=='aws-amplify']\" --output yaml" \
  "$toolkit get-skill-metadata --skill-name aws-amplify --query '{name:name,version:skillVersion,category:categories[0],files:length(files)}' --output table" \
  'cat ~/.claude/skills/aws-amplify/.aws-skill-metadata'
shot 09-amplify-skill/02-used 'python3 scripts/amplify-skill-proof.py used | tail -33'
shot 09-amplify-skill/03-hosting \
  "aws amplifygen3 app get --profile recallcheck --region eu-north-1 --app recallcheck --query '{app:App.AppName,backend:Backend.Status,firewall:Security.Firewall,live:Environments[?name==\`production\`].url|[0]}' --output yaml" \
  'curl -sI https://recallcheck.amplify.app/recall/sample | grep -iE "^(HTTP|content-type|strict|x-frame|x-content)"'
shot 11-markets/01-watchers \
  "for m in us ca eu; do f=\$($lambda list-functions --query \"Functions[?contains(FunctionName, 'watcher\$m')].FunctionName | [0]\" --output text); $lambda invoke --function-name \"\$f\" --cli-read-timeout 320 --cli-binary-format raw-in-base64-out --payload '{}' /tmp/watcher-\$m.json > /dev/null && echo \"\${m^^}  \$(cat /tmp/watcher-\$m.json)\"; done"
shot 13-gen-3/01-access-rules 'make -s test-access | tail -34'
shot 13-gen-3/02-live-database \
  "aws amplifygen3 app get --profile recallcheck --region eu-north-1 --app recallcheck --query 'Backend.{status:Status,database:DatabaseUsage}' --output yaml" \
  'key=$(aws amplifygen3 backend info --profile recallcheck --region eu-north-1 --app recallcheck --env production --query PublishableKey --output text)' \
  'curl -s -H "apikey: $key" "https://recallcheck.backend.amplify.app/rest/households?select=id" | jq "{code, hint: .hint[:95]}"'
