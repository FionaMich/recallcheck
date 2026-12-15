// Screenshots a built stack-diagram HTML in both themes: node scripts/render-diagram.mjs in.html out.png
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'

const [src, out] = process.argv.slice(2)
// shortcut: falls back to the installed Chromium when Playwright's own build is missing; drop once `npx playwright install` has run
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 })
await page.goto(pathToFileURL(src).href)
await page.waitForTimeout(1000)
await page.addStyleTag({ content: '.scroller{border-radius:0!important;border:none!important}.canvas{border-radius:0!important}' })
for (const [theme, file] of [[null, out], ['dark', out.replace(/\.png$/, '-dark.png')]]) {
  await page.evaluate((t) => (t ? document.documentElement.setAttribute('data-theme', t) : document.documentElement.removeAttribute('data-theme')), theme)
  await page.waitForTimeout(150)
  await page.locator('.canvas').screenshot({ path: file })
  console.log(file)
}
await browser.close()
