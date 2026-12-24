import { expect, test, type Page } from '@playwright/test'

const main = (page: Page) => page.getByRole('navigation', { name: 'Main' }).first()

async function openPet(page: Page, name: string): Promise<void> {
  await main(page).getByRole('button', { name: 'Clients' }).click()
  await page.locator('#directory_dog_search').fill(name)
  await page.getByRole('button', { name }).first().click()
  await expect(page.locator('.profile-panel')).toBeVisible({ timeout: 15_000 })
}

test('half-typed changes: the bar appears, and every way out asks', async ({ page }) => {
  await page.goto('/')
  await openPet(page, 'SynDog Fluff')

  // Nothing changed yet: nothing to save, so no bar over the page.
  await expect(page.locator('.action-bar')).toHaveCount(0)
  await page.getByLabel('Temperament').fill('half-typed')
  await expect(page.locator('.action-bar')).toContainText('Unsaved changes')

  const asked: string[] = []
  page.on('dialog', (d) => {
    asked.push(d.message())
    void d.dismiss()
  })
  // Back, a tab, and the same tab again: each asks, and "no" stays put.
  await page.getByRole('button', { name: 'Back' }).click()
  await main(page).getByRole('button', { name: 'Home' }).click()
  await main(page).getByRole('button', { name: 'Clients' }).click()
  expect(asked).toHaveLength(3)
  await expect(page.getByLabel('Temperament')).toHaveValue('half-typed')
})

test('owner page: a clean Back just leaves, a changed one asks', async ({ page }) => {
  await page.goto('/')
  await openPet(page, 'SynDog Fluff')
  await page.locator('.profile-hero .linkish').click()
  await expect(page.locator('#own_name')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.action-bar')).toHaveCount(0)

  let asked = 0
  page.on('dialog', (d) => {
    asked += 1
    void d.accept()
  })
  await page.locator('#own_area').fill('Somewhere')
  await expect(page.locator('.action-bar')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.locator('#own_area')).toHaveCount(0)
  expect(asked).toBe(1)
})

test('the tab you are on goes back to its first screen', async ({ page }) => {
  await page.goto('/')
  await openPet(page, 'SynDog Fluff')
  await main(page).getByRole('button', { name: 'Clients' }).click()
  await expect(page.getByRole('heading', { name: 'Clients', exact: true })).toBeVisible()
  await expect(page.locator('.client-row').first()).toBeVisible({ timeout: 15_000 })
})

test('a form opened from ＋ New does not come back on its own', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /Expense/ }).click()
  await expect(page.getByLabel('Total paid')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await main(page).getByRole('button', { name: 'Home' }).click()
  await main(page).getByRole('button', { name: 'Money' }).click()
  await expect(page.locator('.books-strip')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByLabel('Total paid')).toHaveCount(0)
})

test('clients: only the pets with missing basics; nobody found offers a new client', async ({
  page,
}) => {
  await page.goto('/')
  await main(page).getByRole('button', { name: 'Clients' }).click()
  await expect(page.locator('.client-row').first()).toBeVisible({ timeout: 15_000 })
  const all = await page.locator('.client-row').count()
  // The squares only show on a pet with a gap.
  const missing = await page.locator('.client-row .basics-pips').count()
  expect(missing).toBeGreaterThan(0)
  await page.getByRole('button', { name: `${missing} missing basics` }).click()
  await expect(page.locator('.client-row')).toHaveCount(missing)
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.locator('.client-row')).toHaveCount(all)

  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /New visit/ }).click()
  await page.locator('#dog_search').fill('nobody like this')
  // On a phone the ＋ beside the search has no words, so the offer is spelled out.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.pick-none').getByRole('button', { name: 'New client' }).click()
  await expect(page.getByRole('heading', { name: 'New client' })).toBeVisible()
  await expect(page.locator('#owner_name')).toBeVisible()
})
