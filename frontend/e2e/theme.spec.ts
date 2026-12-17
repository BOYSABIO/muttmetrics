import { expect, test } from '@playwright/test'

// Snow has to be white whatever the page wears: in 0.12.0 it was painted with
// the paper's colours, so dark mode turned it brown.
for (const theme of ['light', 'dark'] as const) {
  test(`christmas: the snow is white in ${theme} mode`, async ({ page }) => {
    await page.addInitScript((t) => {
      localStorage.setItem('muttmetrics.theme', t)
      localStorage.setItem('muttmetrics.festive', 'on')
    }, theme)
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const flake = page.locator('.snowfall i').first()
    await expect(flake).toBeAttached()
    // The flakes are hidden under reduced motion, but their colour still computes.
    expect(await flake.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgb(255, 255, 255)',
    )
  })
}
