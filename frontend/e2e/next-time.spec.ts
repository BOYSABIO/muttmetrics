import { expect, test, type Page } from '@playwright/test'

const main = (page: Page) => page.getByRole('navigation', { name: 'Main' }).first()
const note = (page: Page) => page.getByRole('complementary', { name: 'For next time' })

async function newVisit(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /New visit/ }).click()
}

/** From the wizard's first step to its last, with the least it needs. */
async function toDetails(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.locator('#actual_minutes').fill('40')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.locator('#service_id').selectOption({ index: 1 })
  await page.locator('#final_price').fill('50')
}

async function save(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save visit' }).click()
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible({ timeout: 15_000 })
}

test('two pets at once, and a note that lasts until the next groom', async ({ page }) => {
  const id = Date.now().toString(36)
  const [first, second] = [`SynDog One ${id}`, `SynCat Two ${id}`]

  // One new owner, two pets, one form.
  await page.goto('/')
  await newVisit(page)
  await page.getByRole('button', { name: 'New client' }).first().click()
  await page.locator('#owner_name').fill(`Syn Pair ${id}`)
  await page.locator('#pet_name').fill(first)
  await page.getByRole('button', { name: '+ Another pet' }).click()
  await page.getByLabel('Pet name 2').fill(second)
  await page.getByText('Cat', { exact: true }).last().click()
  await page.getByRole('button', { name: 'Continue to visit' }).click()
  await expect(page.getByRole('heading', { name: first })).toBeVisible({ timeout: 15_000 })
  await expect(note(page)).toHaveCount(0)

  // Leave a note after the first groom; the second pet is one tap away and has none.
  await toDetails(page)
  await page.getByLabel('For next time').fill('Sore spot behind the left ear')
  await save(page)
  await page.getByRole('button', { name: new RegExp(second) }).click()
  await expect(page.getByRole('heading', { name: second })).toBeVisible()
  await toDetails(page)
  await expect(note(page)).toHaveCount(0)
  await expect(page.getByLabel('For next time')).toHaveValue('')
  await save(page)
  await page.getByRole('button', { name: 'Done' }).click()

  // Marked in the list, at the top of the profile, and all through the next visit.
  await main(page).getByRole('button', { name: 'Clients' }).click()
  await page.locator('#directory_dog_search').fill(id)
  await expect(page.locator('.client-row')).toHaveCount(2, { timeout: 15_000 })
  await expect(page.getByRole('img', { name: 'Note for next time' })).toHaveCount(1)
  await page.getByRole('button', { name: first }).first().click()
  await expect(note(page)).toContainText('Sore spot behind the left ear')
  await page.getByRole('button', { name: 'Start visit' }).click()
  await expect(note(page)).toContainText('Sore spot behind the left ear')

  // Still true: one tap keeps it, and it can be added to.
  await toDetails(page)
  await page.getByRole('button', { name: 'Keep it' }).click()
  await expect(page.locator('#next_time_note')).toHaveValue('Sore spot behind the left ear')
  await page.locator('#next_time_note').fill('Ear is better, check once more')
  await save(page)
  await page.getByRole('button', { name: 'Done' }).click()

  // A groom without a note: nothing to show any more.
  await newVisit(page)
  await page.locator('#dog_search').fill(first)
  await page.getByRole('button', { name: new RegExp(first) }).click()
  await expect(note(page)).toContainText('Ear is better, check once more')
  await toDetails(page)
  await save(page)
  await page.getByRole('button', { name: 'Done' }).click()
  await main(page).getByRole('button', { name: 'Clients' }).click()
  await page.locator('#directory_dog_search').fill(first)
  await page.getByRole('button', { name: first }).first().click()
  await expect(page.locator('.profile-panel')).toBeVisible({ timeout: 15_000 })
  await expect(note(page)).toHaveCount(0)
  // Not lost: it stays with the groom it was written after.
  await expect(page.locator('.dir-visit-list')).toContainText('Ear is better, check once more')
})

test('new client: the same name twice is caught, an empty row is ignored', async ({ page }) => {
  const id = Date.now().toString(36)
  await page.goto('/')
  await newVisit(page)
  await page.getByRole('button', { name: 'New client' }).first().click()
  await page.locator('#owner_name').fill(`Syn Twice ${id}`)
  await page.locator('#pet_name').fill(`SynDog Same ${id}`)
  await page.getByRole('button', { name: '+ Another pet' }).click()
  await page.getByLabel('Pet name 2').fill(`syndog same ${id}`)
  await page.getByRole('button', { name: 'Continue to visit' }).click()
  await expect(page.getByRole('alert')).toContainText('same name')
  await page.getByLabel('Pet name 2').fill('')
  await page.getByRole('button', { name: 'Continue to visit' }).click()
  await expect(page.getByRole('heading', { name: `SynDog Same ${id}` })).toBeVisible({
    timeout: 15_000,
  })
})
