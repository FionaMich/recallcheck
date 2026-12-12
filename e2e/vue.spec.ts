import { test, expect } from '@playwright/test'

test('the home page tells the story and labels the data as synthetic', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('matched to the lot')
  await expect(page.getByRole('note')).toContainText(/synthetic/i)
  await expect(page.getByRole('heading', { name: /Six agents/ })).toBeVisible()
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
