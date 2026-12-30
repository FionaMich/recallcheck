import { test, expect } from '@playwright/test'

test('the home page tells the story and labels the data as synthetic', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('matched to the lot')
  await expect(page.getByRole('note')).toContainText(/synthetic/i)
  await expect(page.getByRole('heading', { name: /Six agents/ })).toBeVisible()
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('the home page loads and shows the demo still, instead of freezing', async ({ page }) => {
    await page.goto('/', { timeout: 15_000 })
    await expect(page.getByRole('heading', { level: 1 })).toContainText('matched to the lot')
  })
})

test('the verify page refuses a malformed hash without calling the API', async ({ page }) => {
  await page.goto('/verify')
  await page.getByLabel('Receipt hash').fill('not-a-hash')
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('alert')).toContainText('64 characters')
})

test('the recall page checks a pack in the browser and sends the person to their pharmacist', async ({ page }) => {
  await page.goto('/recall/sample')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Propranolol')
  await expect(page.getByRole('img', { name: /medicine bottle with its label/ })).toBeVisible()
  await page.getByRole('button', { name: 'Try the recalled pack' }).click()
  await expect(page.getByRole('status')).toContainText('Your pack is named in this recall')
  await expect(page.getByRole('status')).toContainText('Speak to your pharmacist')

  await page.getByLabel('Lot number', { exact: true }).fill('PK00000000')
  await page.getByRole('button', { name: 'Check my pack' }).click()
  await expect(page.getByRole('status')).toContainText('Your lot is not listed')
})

test('the recall page refuses a link that is not a notice fingerprint', async ({ page }) => {
  await page.goto('/recall/not-a-hash')
  await expect(page.getByRole('alert')).toContainText('64-character fingerprint')
})

test('a photo of the pack’s DataMatrix is decoded in the page and checked against the recall', async ({ page }) => {
  await page.goto('/recall/sample')
  await page.getByLabel('Upload a photo of the pack barcode').setInputFiles('src/assets/samples/D-0194-2027-datamatrix.png')
  await expect(page.getByRole('status')).toContainText('Your pack is named in this recall', { timeout: 20_000 })
  await expect(page.getByText('Scanned GTIN 00351991817017')).toContainText('lot PK25110035')
  await expect(page.getByLabel('Product code (NDC)')).toHaveValue('51991-817-01')
})

test('pharmacy mode quarantines a recalled lot and raises an FMD alert for a suspect pack', async ({ page }) => {
  await page.goto('/pharmacy')
  const scan = (serial: string) => page.locator('li', { hasText: serial }).getByRole('button', { name: 'Scan this' }).click()
  const status = page.getByRole('status')

  await scan('SYNTH0001')
  await expect(status).toContainText('Received, but this lot is recalled')
  await page.getByRole('radio', { name: 'Dispense' }).click()
  await scan('SYNTH0001')
  await expect(status).toContainText('Do not dispense')
  await page.getByRole('button', { name: 'Quarantine the 1 in stock' }).click()
  await expect(page.locator('.trace')).toContainText('1 quarantined')

  await page.getByRole('radio', { name: /Ireland/ }).click()
  await page.getByRole('radio', { name: 'Receive' }).click()
  await scan('EUSYN9999')
  await expect(status).toContainText('Alert: possible falsified medicine')
})

test('EC-ASK-015 the Ask page shows a cited answer, its notices and the pharmacist line', async ({ page }) => {
  const noticeHash = 'a'.repeat(64)
  const answer = {
    id: '123e4567-e89b-42d3-a456-426614174000', outcome: 'answered', message: '',
    sentences: [{ text: 'Lot PK25110035 is named.', cites: [1] }],
    sources: [{ n: 1, noticeHash, title: 'Propranolol', source: 'FDA', sourceId: 'D-0194-2027', classification: 'Class II', url: '', keywordRank: 1, vectorRank: 2, similarity: 0.5, score: 0.03 }],
    note: 'Speak to your pharmacist.',
    meta: { retrieval: 'hybrid', promptVersion: 'test', embedModel: 'test', answerModel: 'test', embedTokens: 1, inputTokens: 1, outputTokens: 1, sentencesDropped: 0, ms: 1 },
  }
  await page.route('**/graphql', (route) => route.fulfill({ json: { data: { askRecalls: JSON.stringify(answer) } } }))
  await page.goto('/ask')
  await page.getByLabel('Your question').fill('Which capsules had metal contamination?')
  await page.getByRole('button', { name: '→ Ask', exact: true }).click()
  await expect(page.getByText('Lot PK25110035 is named.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Source 1' })).toHaveAttribute('href', `/recall/${noticeHash}`)
  await expect(page.getByText('Speak to your pharmacist.', { exact: true })).toBeVisible()
})
