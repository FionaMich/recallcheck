#!/usr/bin/env python3
"""Proof for the hackathon that the AWS Amplify skill was installed and used to build RecallCheck.

Reads the skill's install folder and this project's Claude Code session logs, and prints every time
the skill was loaded and every reference file of it that was read, with the repository file each
one shaped. Run: python3 scripts/amplify-skill-proof.py installed|used
"""
import glob, json, os, re, sys

HOME = os.path.expanduser("~")
SKILL = os.path.join(HOME, ".claude/skills/aws-amplify")
LOGS = os.path.join(HOME, ".claude/projects", re.sub(r"[^A-Za-z0-9]", "-", os.getcwd()))
SHAPED = {
    "gen2": "amplify/ layout, the home of the agents (ADR 0001)",
    "getting-started": "the AWS profile and command line setup",
    "backend-available": "what runs on Gen 3 and what on CDK (ADR 0001)",
    "integration-custom": "custom CDK resources in amplify/backend.ts",
    "gen2-scaffolding": "package.json, amplify/package.json, tsconfig",
    "gen2-auth-backend": "amplify/auth/resource.ts (email sign-in, TOTP MFA)",
    "gen2-data-schema": "amplify/data/resource.ts (owner and caregiver rules)",
    "gen2-data-relationships": "amplify/data/resource.ts (secondary indexes)",
    "gen2-functions": "amplify/functions/*/resource.ts (the agent Lambdas)",
    "gen2-cdk-geo-pubsub": "amplify/backend.ts (EventBridge bus, KMS key, Guardrail)",
    "gen2-hosting": "web hosting on Amplify",
    "gen2-functions-apis": "amplify/data/resource.ts (askRecalls, rateAnswer)",
    "gen2-data-client": "src/lib/ask-client.ts",
    "core-app": "amplify.jsonc",
    "core-routes": "hosting/server.mjs (routes and headers)",
    "deployment-deploy": "scripts/publish-site.sh",
    "deployment-ci-cd": "scripts/publish-site.sh (prebuilt deploy)",
    "core-var": "scripts/publish-site.sh (build variables)",
    "agent-workflows": ".github/workflows/live-check.yml (kept awake)",
    "troubleshooting": ".github/workflows/live-check.yml (kept awake)",
    "domains": "the public web address",
    "isr-cache": "hosting/server.mjs (caching)",
    "backend-add": "amplify.jsonc (backend)",
    "backend-environments": "amplify.jsonc (preview and production)",
    "backend-deploy": "scripts/publish-site.sh",
    "backend-endpoint": "src/lib/backend.ts",
    "backend-migrations-create": "migrations/ (households, medicines, alerts)",
    "backend-auth-grants-rls": "migrations/ (grants, row level security)",
    "backend-auth-policies": "migrations/ (owner and caregiver policies)",
    "backend-auth-config": "amplify.jsonc (sign-in, two-factor)",
    "backend-auth-signup-email": "src/components/SignInForm.vue (email verification)",
    "backend-auth-signin": "src/components/SignInForm.vue",
    "backend-auth-data-api": "scripts/check-access.mjs",
    "backend-auth-users": "migrations/ (delete with the account)",
    "backend-sdk-client": "src/lib/backend.ts",
    "backend-sdk-auth": "src/components/SignInForm.vue",
    "backend-sdk-server": "amplify/functions/shared (database access)",
    "backend-sdk-admin": "amplify/functions/shared (database access)",
    "backend-page-with-login": "src/views/AppView.vue",
    "backend-local-run": "make test-access (local database)",
    "gen2-ai": "why 'Ask the recalls' is a custom query, not an AI route",
}


def installed() -> None:
    meta = open(os.path.join(SKILL, ".aws-skill-metadata")).read().strip()
    head = open(os.path.join(SKILL, "SKILL.md")).read().split("---")[1]
    refs = sorted(os.listdir(os.path.join(SKILL, "references")))
    print(f"skill folder      {SKILL.replace(HOME, '~')}")
    print(f"toolkit metadata  {meta}")
    print(f"name              {re.search(r'name: (.+)', head).group(1)}")
    print(f"reference files   {len(refs)}, Gen 2 ones: {', '.join(r[:-3] for r in refs if r.startswith('gen2'))[:150]}")


def used() -> None:
    rows, guides = [], {f[:-3] for f in os.listdir(os.path.join(SKILL, "references"))}
    for path in glob.glob(os.path.join(LOGS, "*.jsonl")):
        for line in open(path):
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("type") != "assistant":
                continue
            for c in e.get("message", {}).get("content") or []:
                if c.get("type") != "tool_use":
                    continue
                i = c.get("input", {})
                if c.get("name") == "Skill" and i.get("skill") == "aws-amplify":
                    rows.append((e["timestamp"][:16], "loaded the aws-amplify skill", ""))
                text = i.get("command", "") + i.get("file_path", "")
                # left out: commands that read these logs, and ones that write a file, which can name a guide without reading it
                if "skills/aws-amplify/references" in text and ".claude/projects" not in text and "<<" not in text:
                    read = re.findall(r"([a-z0-9-]+)\.md\b", text)
                    loop = re.search(r"for f in ([a-z0-9 -]+);", text)
                    for ref in dict.fromkeys(read + (loop.group(1).split() if loop else [])):
                        if ref in guides:
                            rows.append((e["timestamp"][:16], f"read references/{ref}.md", SHAPED.get(ref, "")))
    # one line per guide per day: reading it again an hour later is not a second use
    rows = {(when[:10], what): (when, what, shaped) for when, what, shaped in sorted(rows, reverse=True)}.values()
    rows = sorted(rows)
    for when, what, shaped in rows:
        print(f"{when.replace('T', ' ')} UTC  {what:<45} {shaped}")
    print(f"\n{len(rows)} uses, from {len(glob.glob(os.path.join(LOGS, '*.jsonl')))} session log(s)")


{"installed": installed, "used": used}[sys.argv[1]]()
