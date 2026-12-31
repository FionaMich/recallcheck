// README pictures of the 3D scenes: node scripts/look-shots.mjs [site-url]
// The bottle GIFs (light and dark), the two-phone picture, the three home recalls and the phone menu.
// Needs a GPU for smooth scenes, and python3 with Pillow to join the frames.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const site = process.argv[2] ?? 'https://recallcheck.amplify.app'
const live = '.github/readme/10-live-site'
const look = '.github/readme/14-new-look'
mkdirSync(look, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'look-'))
const python = (code, ...args) => execFileSync('python3', ['-c', code, ...args], { stdio: 'inherit' })
const jpg = (page, path, extra = {}) => page.screenshot({ path, type: 'jpeg', quality: 85, timeout: 60_000, ...extra })

const desktop = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5 }
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const browser = await chromium.launch({ args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] })
const open = async (options, colorScheme, path) => {
  const context = await browser.newContext({ ...options, colorScheme })
  const page = await context.newPage()
  page.on('pageerror', (e) => { throw e })
  await page.goto(site + path, { waitUntil: 'networkidle' })
  return page
}
const type = async (page, code, lot, delay = 0) => {
  await page.getByLabel(/Product code/).pressSequentially(code, { delay })
  await page.getByPlaceholder('Printed next to EXP').pressSequentially(lot, { delay })
}
const check = async (page) => {
  await page.getByRole('button', { name: 'Check my pack' }).click()
  await page.getByRole('status').filter({ hasText: 'Your pack is named in this recall' }).waitFor()
}

// The bottle, filmed with Chrome's screencast and resampled to one frame every 160 ms.
for (const scheme of ['light', 'dark']) {
  const context = await browser.newContext({ ...desktop, deviceScaleFactor: 1, colorScheme: scheme })
  const page = await context.newPage()
  await page.goto(site + '/recall/sample', { waitUntil: 'networkidle' })
  const box = page.locator('.diagram')
  await box.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 160))
  await page.waitForTimeout(700)
  const clip = await box.boundingBox()
  const dir = join(tmp, scheme)
  mkdirSync(dir)
  const cdp = await context.newCDPSession(page)
  const times = []
  cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    writeFileSync(join(dir, `${times.length}.jpg`), Buffer.from(data, 'base64'))
    times.push(Date.now())
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 2 })
  await page.waitForTimeout(4000)
  await type(page, '51991-817-01', 'PK25110035', 130)
  await page.waitForTimeout(800)
  await check(page)
  await page.waitForTimeout(3500)
  await cdp.send('Page.stopScreencast')
  await context.close()
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ times, clip }))
  python(`
import json, sys
from PIL import Image
d, out = sys.argv[1:]
m = json.load(open(d + '/meta.json')); t = m['times']; c = m['clip']
box = [round(v) for v in (c['x'], c['y'], c['x'] + c['width'], c['y'] + c['height'])]
frames, i, at = [], 0, t[0]
while at <= t[-1]:
    while i + 1 < len(t) and t[i + 1] <= at: i += 1
    im = Image.open(f'{d}/{i}.jpg').convert('RGB').crop(box)
    frames.append(im.resize((480, round(480 * im.height / im.width)), Image.LANCZOS)); at += 160
key = frames[-1].quantize(128)
frames = [f.quantize(palette=key, dither=0) for f in frames]
frames[0].save(out, save_all=True, append_images=frames[1:], duration=160, loop=0, optimize=True)
print(out, len(frames), frames[0].size)
`, dir, `${live}/18-bottle${scheme === 'dark' ? '-dark' : ''}.gif`)
}

// Two phones side by side: light before a check, dark after the recalled lot.
for (const scheme of ['light', 'dark']) {
  const page = await open(phone, scheme, '/recall/sample')
  if (scheme === 'dark') { await type(page, '51991-817-01', 'PK25110035'); await check(page) }
  await page.locator('.diagram').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90))
  await page.waitForTimeout(3500)
  await jpg(page, join(tmp, `${scheme}.jpg`), { quality: 95 })
  if (scheme === 'dark') {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(1200)
    await jpg(page, `${look}/06-recall-phone.jpg`)
  }
  await page.context().close()
}
python(`
import sys
from PIL import Image
a, b = (Image.open(p) for p in sys.argv[1:3])
w = Image.new('RGB', (a.width + b.width + 40, a.height), 'white')
w.paste(a, (0, 0)); w.paste(b, (a.width + 40, 0)); w.save(sys.argv[3], quality=85)
`, join(tmp, 'light.jpg'), join(tmp, 'dark.jpg'), `${live}/19-bottle-phone.jpg`)

const home = await open(desktop, 'light', '/')
for (const [file, country] of [['01-us', 'United States'], ['02-canada', 'Canada'], ['03-eu', 'European Union']]) {
  await home.getByRole('button', { name: country }).click()
  await home.evaluate(() => window.scrollTo(0, 0))
  await home.waitForTimeout(3500)
  await jpg(home, `${look}/${file}.jpg`)
}
await home.context().close()

const small = await open(phone, 'light', '/')
await small.waitForTimeout(3000)
await jpg(small, `${look}/04-home-phone.jpg`)
await small.getByRole('button', { name: 'Open menu' }).click()
await small.waitForTimeout(800)
await jpg(small, `${look}/05-menu-phone.jpg`)
await browser.close()
rmSync(tmp, { recursive: true })
