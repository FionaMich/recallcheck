// Screenshots the live site, desktop and phone: node scripts/site-shots.mjs [site-url]
// Anonymous browser against the public URL, so the pictures show exactly what a judge sees.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const site = process.argv[2] ?? process.env.RECALLCHECK_SITE_URL ?? 'https://main.d3nvjgcuue3k65.amplifyapp.com'
const dir = '.github/readme/10-live-site'
mkdirSync(dir, { recursive: true })

const scan = (page, serial) => page.locator('li', { hasText: serial }).getByRole('button', { name: 'Scan this' }).click()
const status = (page, text) => page.getByRole('status').filter({ hasText: text }).waitFor()

const shots = [
  ['01-home', '/', async () => {}],
  ['02-recall-notice', '/recall/sample', async () => {}],
  ['02-recall-affected', '/recall/sample', async (page) => {
    await page.getByRole('button', { name: 'Try the recalled pack' }).click()
    await status(page, 'Your pack is named in this recall')
  }],
  ['03-receipt-verified', `/verify/${process.env.VITE_SAMPLE_RECEIPT ?? 'ac30c6746cc7b4ed35901cd98bfc3548b258572a845371473a485c98754fe860'}`, async (page) => {
    await status(page, 'Genuine. This receipt')
  }],
  ['04-pharmacy-us-recalled', '/pharmacy', async (page) => {
    await scan(page, 'SYNTH0001')
    await status(page, 'Received, but this lot is recalled')
    await page.getByRole('radio', { name: 'Dispense' }).click()
    await scan(page, 'SYNTH0001')
    await status(page, 'Do not dispense')
  }],
  ['05-pharmacy-eu-falsified', '/pharmacy', async (page) => {
    await page.getByRole('radio', { name: /Ireland/ }).click()
    await page.getByRole('radio', { name: 'Receive' }).click()
    await scan(page, 'EUSYN9999')
    await status(page, 'possible falsified medicine')
  }],
  ['06-sign-in', '/app', async (page) => { await page.waitForTimeout(1500) }],
]

const devices = [
  ['desktop', { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }],
]

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
for (const [device, options] of devices) {
  const context = await browser.newContext({ ...options, colorScheme: 'dark', reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.on('pageerror', (e) => { throw new Error(`${device}: page error ${e.message}`) })
  for (const [name, path, act] of shots.filter(([n]) => !process.env.SHOT || n === process.env.SHOT)) {
    await page.goto(site + path, { waitUntil: 'networkidle' })
    await act(page)
    await page.waitForTimeout(400)
    const verdict = page.getByRole('status').first()
    // The header is sticky, so scrollIntoView would hide the top of the target under it.
    const toTop = (loc) => loc.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 96))
    if (name.includes('pharmacy') && device === 'desktop') await toTop(page.locator('.counter .tag').first())
    else if (!['01-home', '02-recall-notice', '06-sign-in'].includes(name) && await verdict.count()) {
      await (device === 'phone' ? toTop(verdict) : verdict.scrollIntoViewIfNeeded())
    }
    const file = `${dir}/${name}-${device}.jpg`
    await page.screenshot({ path: file, type: 'jpeg', quality: 85, timeout: 120_000 })
    console.log(file)
  }
  await context.close()
}
await browser.close()
