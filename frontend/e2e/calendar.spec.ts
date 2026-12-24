import { expect, test, type Page } from '@playwright/test'

const main = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).first()
const dialog = (page: Page) => page.locator('.booking-dialog')

async function addNew(page: Page, item: RegExp): Promise<void> {
  await page.locator('.bottom-add, .header-new-visit').filter({ visible: true }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

/** A new client with two dogs, booked from ＋ New for today. */
async function bookPair(page: Page, id: string, start: string): Promise<void> {
  await addNew(page, /Booking/)
  await dialog(page).getByRole('button', { name: 'New client' }).first().click()
  await page.locator('#owner_name').fill(`Syn Cal ${id}`)
  await page.locator('#pet_name').fill(`SynDog Aa ${id}`)
  await page.getByRole('button', { name: '+ Another pet' }).click()
  await page.getByLabel('Pet name 2').fill(`SynDog Bb ${id}`)
  await page.getByRole('button', { name: 'Continue to booking' }).click()

  // Both come along without another tap. New pets have no history: say what and how long.
  await expect(dialog(page).getByRole('checkbox', { checked: true })).toHaveCount(2, {
    timeout: 15_000,
  })
  for (const i of [0, 1]) {
    await dialog(page).getByLabel('Service').nth(i).selectOption({ label: 'Full groom' })
    await expect(dialog(page).getByLabel('Minutes').nth(i)).toHaveValue('90')
  }
  await dialog(page).getByLabel('Minutes').nth(1).fill('60')
  await page.locator('#booking_start').fill(start)
  await expect(page.locator('.booking-plan')).toContainText('Ready about')
}

test('book two dogs back to back, groom one from the calendar, and it closes itself', async ({
  page,
}) => {
  const id = Date.now().toString(36)
  await page.goto('/')
  await bookPair(page, id, '08:00')
  await expect(page.locator('.booking-plan')).toContainText(`08:00 SynDog Aa ${id}`)
  await expect(page.locator('.booking-plan')).toContainText(`09:30 SynDog Bb ${id}`)
  await dialog(page).getByText('Somewhere else').click()
  await page.getByLabel('Place').fill(`Partner ${id}`)
  await dialog(page).getByRole('button', { name: 'Save booking' }).click()

  const block = page.locator('.cal-block', { hasText: id })
  await expect(block).toContainText('08:00–09:30', { timeout: 15_000 })
  await expect(block).toContainText('09:30–10:30')
  await expect(block).toContainText(`Partner ${id}`)

  // Start the first one from here; its service is filled in already.
  await block.click()
  await dialog(page).getByRole('button', { name: `Start visit: SynDog Aa ${id}` }).click()
  await expect(page.getByRole('heading', { name: `SynDog Aa ${id}` })).toBeVisible()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.locator('#actual_minutes').fill('85')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.locator('#service_id')).toHaveValue(/\d+/)
  await page.locator('#final_price').fill('70')
  await page.locator('#next_time_note').fill('Nervous with the dryer')
  await page.getByRole('button', { name: 'Save visit' }).click()
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Done' }).click()

  // Back in the calendar: one done, the other still to come.
  await block.click()
  await expect(dialog(page).locator('.booking-pet-done')).toHaveCount(1)
  await expect(
    dialog(page).getByRole('button', { name: `Start visit: SynDog Bb ${id}` }),
  ).toBeVisible()
  // A booking with a groom in it can't be called off any more.
  await expect(dialog(page).getByRole('button', { name: 'Cancelled' })).toHaveCount(0)

  // The dog's page, and Back to the same place.
  await dialog(page).getByRole('button', { name: `SynDog Aa ${id} Done` }).click()
  await dialog(page).getByRole('button', { name: `Open SynDog Aa ${id}'s profile` }).click()
  await expect(page.locator('.profile-panel')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Nervous with the dryer')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(block).toBeVisible({ timeout: 15_000 })
})

test('Home shows the next seven days; a tap opens the booking there', async ({
  page,
}) => {
  const id = `h${Date.now().toString(36)}`
  await page.goto('/')
  await bookPair(page, id, '11:00')
  await dialog(page).getByRole('button', { name: 'Save booking' }).click()
  await expect(page.locator('.cal-block', { hasText: id })).toBeVisible({ timeout: 15_000 })

  await main(page).getByRole('button', { name: 'Home' }).click()
  const comingUp = page.getByRole('region', { name: 'Coming up' })
  await expect(comingUp.locator('.cal-strip-day')).toHaveCount(7, { timeout: 15_000 })
  const row = comingUp.locator('.cal-card', { hasText: id })
  await expect(row).toContainText('11:00')
  await row.click()

  // A tab per dog, each with its own details; the first one is up.
  await expect(dialog(page).getByRole('button', { name: `Start visit: SynDog Aa ${id}` })).toBeVisible()
  await expect(dialog(page).getByText('None yet')).toBeVisible({ timeout: 15_000 })
  await dialog(page).getByRole('button', { name: `SynDog Bb ${id}`, exact: true }).click()
  await expect(dialog(page).getByRole('button', { name: `Start visit: SynDog Bb ${id}` })).toBeVisible()

  // The owner's page, and Back to Home, not to the calendar.
  await dialog(page).getByRole('button', { name: `Open Syn Cal ${id}'s page` }).click()
  await expect(page.getByRole('heading', { name: `Syn Cal ${id}` })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(row).toBeVisible({ timeout: 15_000 })

  // Last week's numbers have nothing to do with what's coming.
  await expect(comingUp).toBeVisible()
  await page.getByRole('button', { name: 'Previous week' }).click()
  await expect(comingUp).toHaveCount(0)
})

test('move a booking to next week, see the note mark, warn when two overlap', async ({ page }) => {
  const id = `m${Date.now().toString(36)}`
  await page.goto('/')
  await bookPair(page, id, '14:00')
  await dialog(page).getByRole('button', { name: 'Save booking' }).click()
  const block = page.locator('.cal-block', { hasText: id })
  await block.click({ timeout: 15_000 })

  // Only one of them comes, a week later.
  await dialog(page).getByRole('button', { name: 'Edit booking' }).click()
  await dialog(page).getByRole('checkbox', { name: `SynDog Bb ${id}` }).uncheck()
  const day = page.locator('#booking_day')
  const later = new Date(`${await day.inputValue()}T12:00:00`)
  later.setDate(later.getDate() + 7)
  await day.fill(
    `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(later.getDate()).padStart(2, '0')}`,
  )
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(block).toContainText('14:00–15:30', { timeout: 15_000 })
  await expect(block).not.toContainText('SynDog Bb')
  // The page went along to that week.
  await page.getByRole('button', { name: 'Back to this week' }).click()
  await expect(block).toHaveCount(0)

  // Today is free again at 14:00; a booking on top of another says so.
  await bookPair(page, `x${id}`, '08:30')
  await expect(page.getByRole('alert')).toContainText('Overlaps with')
  await page.locator('#booking_start').fill('14:00')
  await expect(page.locator('.booking-clash')).toHaveCount(0)
  await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
})

test('the month: open a booking, book a day, go to its week; the choice is remembered', async ({
  page,
}) => {
  const id = `n${Date.now().toString(36)}`
  await page.goto('/')
  await bookPair(page, id, '07:00')
  await dialog(page).getByRole('button', { name: 'Save booking' }).click()
  await expect(page.locator('.cal-block', { hasText: id })).toBeVisible({ timeout: 15_000 })

  await page.getByRole('button', { name: 'Month', exact: true }).click()
  const today = page.locator('.cal-tile.is-today')
  const chip = today.locator('.cal-chip', { hasText: id })
  await expect(chip).toContainText('07:00', { timeout: 15_000 })
  await chip.click()
  await expect(dialog(page).getByRole('button', { name: `Start visit: SynDog Aa ${id}` })).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Close' }).click()

  // An empty spot books that day.
  await today.locator('.cal-tile-head').click()
  await page.locator('#booking_search').fill(`SynDog Aa ${id}`)
  await dialog(page).getByRole('button', { name: new RegExp(`SynDog Aa ${id}`) }).click()
  await expect(page.locator('#booking_day')).toHaveValue((await today.getAttribute('data-day'))!)
  await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()

  // Another month and back; the tab opens as he left it.
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(today).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to this month' }).click()
  await expect(chip).toBeVisible({ timeout: 15_000 })
  await main(page).getByRole('button', { name: 'Home' }).click()
  await main(page).getByRole('button', { name: 'Calendar' }).click()
  await expect(chip).toBeVisible({ timeout: 15_000 })

  await today.getByRole('button', { name: /show the week/ }).click()
  await expect(page.locator('.cal-block', { hasText: id })).toBeVisible({ timeout: 15_000 })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the week is a list; a cancelled booking stays, crossed out', async ({ page }) => {
    const id = `p${Date.now().toString(36)}`
    await page.goto('/')
    await main(page).getByRole('button', { name: 'Calendar' }).click()
    await expect(page.locator('.cal-day')).toHaveCount(7, { timeout: 15_000 })
    await bookPair(page, id, '18:00')
    await dialog(page).getByRole('button', { name: 'Save booking' }).click()

    const row = page.locator('.cal-card', { hasText: id })
    await expect(row).toBeVisible({ timeout: 15_000 })
    // Home on a phone: the same card, under the numbers.
    await main(page).getByRole('button', { name: 'Home' }).click()
    await expect(page.locator('.coming-up .cal-strip-day')).toHaveCount(7, { timeout: 15_000 })
    await expect(page.locator('.coming-up .cal-card', { hasText: id })).toBeVisible()
    await main(page).getByRole('button', { name: 'Calendar' }).click()
    await row.click({ timeout: 15_000 })
    await dialog(page).getByRole('button', { name: 'Cancelled' }).click()
    await expect(row).toContainText('Cancelled')
    await row.click()
    await expect(dialog(page).getByRole('button', { name: /Start visit/ })).toHaveCount(0)
    await dialog(page).getByRole('button', { name: "It's back on" }).click()
    await expect(row).not.toContainText('Cancelled')
  })

  test('the month: pick a day, see its grooms, and take that day along to the week', async ({
    page,
  }) => {
    const id = `q${Date.now().toString(36)}`
    await page.goto('/')
    await bookPair(page, id, '06:30')
    await dialog(page).getByRole('button', { name: 'Save booking' }).click()
    await page.getByRole('button', { name: 'Month', exact: true }).click()
    const row = page.locator('.cal-month-picked .cal-card', { hasText: id })
    await expect(row).toContainText('06:30–09:00', { timeout: 15_000 })

    const days = page.locator('.cal-month-days .cal-strip-day')
    // Every month has one 15th, and it's never in the days around it.
    const middle = days.filter({ hasText: /^15$/ })
    await middle.click()
    await expect(middle).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.cal-month-picked h2')).toContainText('15')
    await page.getByRole('button', { name: 'Week', exact: true }).click()
    await expect(page.locator('.cal-day')).toHaveCount(7, { timeout: 15_000 })
    await expect(page.locator('.cal-day-date', { hasText: '15' })).toBeInViewport()
  })
})
