// Screenshots the live site, desktop and phone: node scripts/site-shots.mjs [site-url]
// Anonymous browser against the public URL, so the pictures show exactly what a judge sees.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const site = process.argv[2] ?? process.env.RECALLCHECK_SITE_URL ?? 'https://main.d3nvjgcuue3k65.amplifyapp.com'
const dir = '.github/readme/10-live-site'
mkdirSync(dir, { recursive: true })

const scan = (page, serial) => page.locator('li', { hasText: serial }).getByRole('button', { name: 'Scan this' }).click()
const status = (page, text) => page.getByRole('status').filter({ hasText: text }).waitFor()

const askMetal = async (page) => {
  await page.getByLabel('Your question').fill('Which capsules had metal contamination?')
  await page.getByRole('button', { name: '→ Ask', exact: true }).click()
  await page.getByRole('link', { name: 'Source 1' }).first().waitFor({ timeout: 45_000 })
}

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
  ['07-ask-answer', '/ask', askMetal],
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
    else if (name === '07-ask-answer') { if (device === 'phone') await toTop(page.locator('.answer')) }
    else if (!['01-home', '02-recall-notice', '06-sign-in'].includes(name) && await verdict.count()) {
      await (device === 'phone' ? toTop(verdict) : verdict.scrollIntoViewIfNeeded())
    }
    const file = `${dir}/${name}-${device}.jpg`
    await page.screenshot({ path: file, type: 'jpeg', quality: 85, timeout: 120_000 })
    console.log(file)
  }
  await context.close()
}

// Close-ups of single parts of a page, light and dark, for <picture> pairs in the README.
const figures = [
  ['20-alert-phone', '/recall/sample', '#timeline'],
  ['21-pack-label', '/pharmacy', '.hero'],
  ['22-receipt-seal', '/verify', '.verify .top'],
  ['23-ask-how', '/ask', '.hero'],
]
for (const scheme of ['light', 'dark']) {
  const context = await browser.newContext({ ...devices[0][1], colorScheme: scheme, reducedMotion: 'reduce' })
  const page = await context.newPage()
  for (const [name, path, selector] of figures.filter(([n]) => !process.env.SHOT || n === process.env.SHOT)) {
    await page.goto(site + path, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    const file = `${dir}/${name}${scheme === 'dark' ? '-dark' : ''}.jpg`
    // The union of the children's boxes, with a margin: the section's own padding is empty, and the label's offset shadow sits outside its box.
    const clip = await page.locator(selector).first().evaluate((el) => {
      const boxes = [...el.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width && r.height)
      const pad = 32
      const x = Math.min(...boxes.map((r) => r.left)) - pad
      const y = Math.min(...boxes.map((r) => r.top)) + window.scrollY - pad
      return { x, y, width: Math.max(...boxes.map((r) => r.right)) + pad - x, height: Math.max(...boxes.map((r) => r.bottom)) + window.scrollY + pad - y }
    })
    await page.screenshot({ path: file, type: 'jpeg', quality: 85, clip, fullPage: true })
    console.log(file)
  }
  await context.close()
}
await browser.close()
