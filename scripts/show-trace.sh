#!/usr/bin/env bash
# Prints the newest trace of one question to the Ask page, step by step, from AWS X-Ray: scripts/show-trace.sh [profile]
set -euo pipefail
xray="aws xray --profile ${1:-recallcheck} --region eu-north-1"
id=$($xray get-trace-summaries --start-time "$(date -u -d '6 hours ago' +%s)" --end-time "$(date -u +%s)" \
  --filter-expression 'annotation.outcome = "answered"' --query 'TraceSummaries[].[StartTime,Id]' --output text | sort | tail -1 | cut -f2)
$xray batch-get-traces --trace-ids "$id" --query 'Traces[0].Segments[].Document' --output json | python3 -c '
import json, sys
segments = [json.loads(d) for d in json.load(sys.stdin)]
steps = []
def walk(s):
    steps.append(s)
    for child in s.get("subsegments", []): walk(child)
for s in segments: walk(s)
start = min(s["start_time"] for s in steps)
print("starts ms  takes ms  step")
for s in sorted(steps, key=lambda s: (s["start_time"], -s["end_time"])):
    notes = "  ".join(f"{k}={v}" for k, v in s.get("annotations", {}).items() if not k.startswith("aws:"))
    name = s["name"].split("-")[-2] if s["name"].startswith("amplify-") else s["name"]
    print(f"{(s["start_time"]-start)*1000:9.0f} {(s["end_time"]-s["start_time"])*1000:9.0f}  {name:42} {notes}")
'
