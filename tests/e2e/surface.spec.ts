import { test, expect } from '@playwright/test'
import { fixture } from '../fixture'
test('keyboard, reduced-motion, 3D fallback and mobile layout', async ({ browser }) => {
  const env = await fixture(32483)
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (req) => {
      if (!req.url().startsWith(env.origin) && !req.url().startsWith('data:'))
        errors.push('Unexpected origin')
    })
    await page.goto(env.origin, { waitUntil: 'networkidle' })
    await expect(page.locator('canvas')).toHaveCount(0)
    const help = page.getByRole('link', { name: 'Roadside help' })
    await expect(help).toBeInViewport()
    for (let i = 0; i < 8 && !(await help.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab')
    await expect(help).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('h1')).toHaveText('Roadside help')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null
    })
    await page.goto(env.origin, { waitUntil: 'networkidle' })
    await expect(page.locator('canvas')).toHaveCount(0)
    for (const [width, height] of [
      [360, 760],
      [390, 844],
      [768, 1024],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height })
      expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()
      await expect(help).toBeInViewport()
    }
    expect(errors).toEqual([])
    await page.close()
  } finally {
    await env.close()
  }
})

test('the 3D scene keeps running after the old end time', async ({ page }) => {
  const env = await fixture(32483)
  try {
    await page.setViewportSize({ width: 390, height: 760 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 })
    })
    await page.goto(env.origin)
    await expect(page.locator('canvas')).toBeVisible()

    const frame = () => page.screenshot({ clip: { x: 10, y: 440, width: 365, height: 230 } })
    const first = await frame()
    await expect.poll(async () => (await frame()).equals(first)).toBe(false)

    await page.waitForTimeout(11500)
    const later = await frame()
    await expect.poll(async () => (await frame()).equals(later)).toBe(false)
    await page.getByRole('button', { name: 'Pause scene' }).click()
    await page.evaluate(
      () =>
        new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    )
    // The compositor may still present a queued frame after React commits.
    // Require three consecutive matching road images once that queue drains.
    let paused = await frame()
    let matches = 0
    await expect
      .poll(async () => {
        const next = await frame()
        matches = next.equals(paused) ? matches + 1 : 0
        paused = next
        return matches
      })
      .toBeGreaterThanOrEqual(2)
    await page.getByRole('button', { name: 'Play scene', exact: true }).click()
    await expect.poll(async () => (await frame()).equals(paused)).toBe(false)
  } finally {
    await env.close()
  }
})
