// Screenshots the public GitHub pages used to build RecallCheck: node scripts/browser-shots.mjs <ci-run-id>
// Anonymous browser, so the pictures show exactly what a judge sees.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const repo = 'https://github.com/FionaMich/recallcheck'
const run = process.argv[2]
if (!run) throw new Error('usage: node scripts/browser-shots.mjs <ci-run-id>')
const dir = '.github/readme/08-github'
mkdirSync(dir, { recursive: true })

// Job summaries are hidden from signed-out visitors, so none is pictured.
const shots = [
  ['01-repository', repo],
  ['02-pull-requests', `${repo}/pulls?q=is%3Apr`],
  ['03-pull-request-checks', `${repo}/pull/4/checks`],
  ['04-ci-run', `${repo}/actions/runs/${run}`],
]

// shortcut: falls back to the installed Chromium when Playwright's own build is missing; drop once `npx playwright install` has run
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, colorScheme: 'light' })
for (const [name, url] of shots) {
  await page.goto(url, { waitUntil: 'networkidle' })
  const path = `${dir}/${name}.jpg`
  await page.waitForTimeout(800)
  await page.screenshot({ path, type: 'jpeg', quality: 85 })
  console.log(path)
}
await browser.close()
