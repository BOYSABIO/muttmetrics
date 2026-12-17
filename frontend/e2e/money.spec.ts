import { expect, test, type Page } from '@playwright/test'

/** Money has no buttons of its own for adding: everything is in ＋ New. */
async function addFromNew(page: Page, item: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

// A tiny PDF is enough: receipts are kept byte for byte, so no image is needed.
const RECEIPT = {
  name: 'receipt.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n% e2e test receipt\n'),
}

test('money: log an expense with a receipt, then correct it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Money', exact: true }).click()
  await addFromNew(page, /Expense/)
  // The form opens in a dialog over the list, which has its own Category filter.
  const form = page.locator('.books-form')

  await form.locator('.books-receipt-add input[type=file]').setInputFiles(RECEIPT)
  await page.getByLabel('Total paid').fill('11.90')
  await form.getByLabel('Category').selectOption({ label: 'Grooming products & supplies' })
  await page.getByLabel('Shop or company').fill('E2E Pet Supplies')
  await expect(page.locator('.books-vat-preview')).toContainText('incl. €1.90 VAT')
  await page.getByRole('button', { name: /Save expense/ }).click()

  // The number to write on the paper receipt.
  const number = page.locator('.money-done-number')
  await expect(number).toHaveText(/^B-\d{4}-\d{4,}$/, { timeout: 15_000 })
  const receiptNumber = (await number.textContent())!.trim()
  await page.getByRole('button', { name: 'Done' }).click()

  const row = page.locator('.books-row-expense:not(.is-corrected)', { hasText: 'E2E Pet Supplies' })
  await expect(row).toContainText(receiptNumber)
  await expect(row).toContainText('−€11.90')

  // Correct the amount: the old entry stays, cancelled with the reason.
  await row.click()
  await page.getByRole('button', { name: 'Correct', exact: true }).click()
  await page.getByLabel('What was wrong?').fill('Wrong amount')
  await expect(page.locator('.books-receipt-on-file')).toContainText(receiptNumber)
  await page.getByLabel('Total paid').fill('12.90')
  await page.getByRole('button', { name: /Save correction/ }).click()
  await expect(page.locator('.money-done-number')).toHaveText(receiptNumber) // same paper
  await page.getByRole('button', { name: 'Done' }).click()

  await expect(
    page.locator('.books-row-expense:not(.is-corrected)', { hasText: 'E2E Pet Supplies' }),
  ).toContainText('−€12.90')
  await expect(
    page.locator('.books-row-expense.is-corrected', { hasText: 'E2E Pet Supplies' }),
  ).toContainText('Corrected')
  await expect(page.locator('.books-row-correction', { hasText: 'Wrong amount' })).toBeVisible()
})

test('money: no receipt makes a self-made receipt, saved without VAT', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Money', exact: true }).click()
  await addFromNew(page, /Expense/)
  const form = page.locator('.books-form')

  await page.getByRole('button', { name: 'No receipt?' }).click()
  await page.getByLabel('The shop gave none').check()
  await expect(page.locator('.books-explain')).toContainText('self-made receipt')
  await expect(page.locator('.books-vat-line')).toContainText('No VAT')

  await page.getByLabel('Total paid').fill('20.00')
  await form.getByLabel('Category').selectOption({ label: 'Vehicle' })
  await page.getByLabel('Shop or company').fill('E2E Car Park')

  // Without the address and what it was for, it won't save.
  await page.getByRole('button', { name: /Save expense/ }).click()
  await expect(page.getByRole('alert')).toContainText('full name and address')
  await page.getByLabel('Their full name and address').fill('E2E Car Park Ltd, Example Street 1')
  await page.getByRole('button', { name: /Save expense/ }).click()
  await expect(page.getByRole('alert')).toContainText('what it was for')
  await form.getByLabel('What for').fill('Parking at the supplier')
  await page.getByRole('button', { name: /Save expense/ }).click()

  await expect(page.getByRole('status')).toContainText('Expense saved', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Done' }).click()
  const row = page.locator('.books-row-expense', { hasText: 'E2E Car Park' })
  await expect(row).toContainText('Self-made receipt')
  await row.click()
  await expect(page.locator('.books-sheet')).toContainText('Self-made receipt (shop gave none)')
  await expect(page.locator('.books-sheet')).toContainText('E2E Car Park Ltd, Example Street 1')
  await expect(page.locator('.books-sheet')).toContainText('Saved without VAT')
})

test('money: paid with own money shows both halves', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Money', exact: true }).click()
  await addFromNew(page, /Expense/)
  const form = page.locator('.books-form')

  await page.getByRole('button', { name: 'No receipt?' }).click()
  await page.getByLabel("I'll add it later").check()
  await page.getByLabel('Total paid').fill('30.00')
  await form.getByLabel('Category').selectOption({ label: 'Office & other' })
  await page.getByLabel('Shop or company').fill('E2E Own Money Shop')
  await form.locator('.books-segmented label', { hasText: 'My own money' }).click()
  await expect(page.getByRole('radio', { name: 'My own money' })).toBeChecked()
  await page.getByRole('button', { name: /Save expense/ }).click()

  // Even without a photo, the number to write on the paper comes straight away.
  const number = page.locator('.money-done-number')
  await expect(number).toHaveText(/^B-\d{4}-\d{4,}$/, { timeout: 15_000 })
  const paperNumber = (await number.textContent())!.trim()
  await page.getByRole('button', { name: 'Done' }).click()

  // The expense, and under it the money put in: the two entries saved together.
  const row = page.locator('.books-row-expense', { hasText: 'E2E Own Money Shop' })
  await expect(row).toContainText('−€30.00')
  await expect(row).toContainText(paperNumber)
  await expect(row.locator('.books-sub-label')).toContainText('Owner contribution')
  await expect(row.locator('.books-sub-amount')).toHaveText('+€30.00')
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('money: the form slides up as a sheet, then the list shows the new expense', async ({
    page,
  }) => {
    await page.goto('/')
    // On a phone everything is added from the ＋ in the bottom bar.
    await page.getByRole('button', { name: 'Money', exact: true }).click()
    await page.locator('.bottom-add').click()
    await expect(page.getByRole('menuitem')).toHaveCount(4)
    await page.getByRole('menuitem', { name: /Expense/ }).click()
    await expect(page.getByRole('dialog', { name: 'Expense' })).toBeVisible()

    await page.locator('.books-receipt-add input[type=file]').setInputFiles(RECEIPT)
    await page.getByLabel('Total paid').fill('7.49')
    await page.getByLabel('Category').selectOption({ label: 'Office & other' })
    await page.getByLabel('Shop or company').fill('E2E Phone Shop')
    await page.getByRole('button', { name: /Save expense/ }).click()
    await expect(page.locator('.money-done-number')).toHaveText(/^B-\d{4}-\d{4,}$/, {
      timeout: 15_000,
    })
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.locator('.books-row-expense', { hasText: 'E2E Phone Shop' })).toContainText(
      '−€7.49',
    )
  })
})

test('money: count the cash, and say what the difference was', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Money', exact: true }).click()
  await addFromNew(page, /Count the cash/)

  // The first time, one question before the count: was there cash when the
  // books started? ("It was empty" is the usual answer, and the default.)
  await expect(page.getByRole('heading', { name: 'Set up the cash box' })).toBeVisible()
  await page.locator('.books-segmented').getByText('There was cash').click()
  await expect(page.getByLabel('Starting cash')).toBeVisible()
  await page.locator('.books-segmented').getByText('It was empty').click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Count the cash' })).toBeVisible()
  await expect(page.locator('.books-compare')).toContainText('The books expect')
  await page.getByLabel('In the box now').fill('0')
  await expect(page.locator('.books-compare')).toContainText('less in the box')
  await page.getByRole('button', { name: 'Save count' }).click()
  await expect(page.getByRole('alert')).toContainText('what the difference was')
  await page.locator('.books-segmented').getByText('I took money out').click()
  await page.getByRole('button', { name: 'Save count' }).click()

  // A small card says what was saved, then the cash box shows the count.
  await expect(page.locator('.money-done')).toContainText('Cash counted')
  await expect(page.locator('.money-done')).toContainText('Booked as money you took out')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.books-fig-cash')).toContainText('€0.00', { timeout: 15_000 })
  // Counting is in ＋ New and nowhere else: the figure carries no button.
  await expect(page.locator('.books-fig-cash button')).toHaveCount(0)
  await expect(page.locator('.books-fig-cash')).toContainText('counted today')

  // From now on it's only counted: no setup step, and the form says when it was last done.
  await addFromNew(page, /Count the cash/)
  await expect(page.getByRole('heading', { name: 'Count the cash' })).toBeVisible()
  await expect(page.locator('.books-form-sub')).toContainText('Last counted')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
})

test('money: categories come with expenses, and receipts to follow are in Show', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Money', exact: true }).click()
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  const category = page.getByLabel('Filter by category')
  await expect(category).toHaveCount(0)
  await page.getByLabel('Show').selectOption({ label: 'Expenses' })
  await category.selectOption({ label: 'Vehicle' })
  await expect(page.locator('.books-row', { hasText: 'E2E Car Park' })).toBeVisible()
  await expect(page.locator('.books-row', { hasText: 'E2E Own Money Shop' })).toHaveCount(0)

  // The other way round: the one waiting for its receipt, whatever its category.
  await page.getByLabel('Show').selectOption({ label: 'Receipt to follow' })
  await expect(category).toHaveCount(0)
  await expect(page.locator('.books-row', { hasText: 'E2E Own Money Shop' })).toBeVisible()
  await expect(page.locator('.books-row', { hasText: 'E2E Car Park' })).toHaveCount(0)
})

test('money: week, month and all time, like Home', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Money', exact: true }).click()
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  await expect(page.locator('.this-week-meta-row')).toContainText('This week')
  await expect(page.locator('.books-strip')).toBeVisible()
  await page.getByRole('button', { name: 'All time', exact: true }).click()
  await expect(page.locator('.this-week-meta-row')).toContainText('Since the books started')
  // The money logged by the tests above is all in "All", and Show filters it.
  await page.getByLabel('Show').selectOption({ label: 'Owner money' })
  await expect(page.locator('.books-row').first()).toBeVisible({ timeout: 15_000 })
  await page.getByLabel('Show').selectOption({ label: 'Everything' })
  await expect(page.locator('.books-row').first()).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await expect(page.locator('.this-week-meta-row')).toContainText('This month')
})

test('money: owner money is one native form, and a small card says what was saved', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Money', exact: true }).click()
  await addFromNew(page, /Owner money/)
  await page.locator('.books-segmented').getByText('Took money out').click()
  await page.getByLabel('How much came out').fill('25')
  await page.getByRole('button', { name: /^Save · €25.00/ }).click()
  const done = page.locator('.money-done')
  await expect(done).toContainText('Money taken out')
  await expect(done).toContainText('€25.00')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(done).toHaveCount(0)
  await expect(page.locator('.books-row', { hasText: '€25.00' }).first()).toBeVisible()
})
