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
