import { test, expect, type Page } from '@playwright/test'
import { fixture } from '../fixture'
let f: Awaited<ReturnType<typeof fixture>>
test.beforeAll(async () => {
  f = await fixture(32482)
})
test.afterAll(async () => {
  await f?.close()
})
async function checkWidths(page: Page) {
  const original = page.viewportSize()!
  for (const lang of ['te', 'ta', 'en']) {
    await page.locator('.languages').selectOption(lang)
    for (const width of [360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      expect(
        await page.evaluate(() => document.body.scrollWidth - innerWidth),
        page.url() + ' ' + width + ' ' + lang,
      ).toBeLessThanOrEqual(0)
    }
  }
  await page.setViewportSize(original)
}
test('cold and offline help', async ({ browser }) => {
  const cold = await browser.newContext({ javaScriptEnabled: false })
  const page = await cold.newPage()
  await page.goto(f.origin + '/help')
  for (const n of [112, 1033]) await expect(page.locator('a[href="tel:' + n + '"]')).toBeVisible()
  await cold.close()
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
  const help = await context.newPage()
  await help.goto(f.origin + '/help')
  await help.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await help.getByText('Use my location').click()
  await expect(help.locator('#feedback')).toContainText('GPS unavailable')
  await help.getByLabel('Landmark').fill('Test tower')
  await help.getByText('Copy card').click()
  await expect(help.locator('#result')).toHaveText('Copied')
  await context.setOffline(true)
  await help.reload()
  await expect(help.locator('#gps')).toBeVisible()
  await help.getByLabel('Latitude').fill('12.55')
  await help.getByLabel('Longitude').fill('80.21')
  await expect(help.locator('textarea')).toHaveValue(/\+/)
  await context.close()
})
test('lost POST, role handoff, race, disconnected chat and recovery', async ({ browser }) => {
  async function role(name: string) {
    const page = await browser.newPage()
    await page.goto(f.origin + '/demo')
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible()
    return page
  }
  const [d, o, a, b] = await Promise.all(
    ['Driver', 'Operator', 'Ravi · Responder', 'Nila · Responder'].map(role),
  )
  await d.route('**/api/v1/cases', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fetch()
      await route.abort('failed')
    } else await route.continue()
  })
  await d.getByText('Share sample location & submit').click()
  await expect(d.getByText('Checking whether it was received')).toBeVisible()
  await d.unroute('**/api/v1/cases')
  await d.getByText('Check & retry same request').click()
  await expect(d.locator('.case')).toHaveCount(1)
  await d.getByText('Correct landmark & direction').click()
  await expect(d.locator('li').last()).toContainText('correct')
  const refresh = async (p: Page) => p.getByRole('button', { name: 'Refresh' }).click()
  await refresh(o)
  await o.getByText('Take case').click()
  await expect(o.locator('.choice').first()).toContainText('Nila')
  await checkWidths(o)
  await o.evaluate(() => window.scrollTo(0, 0))
  await o.screenshot({ path: 'docs/screens/operator.jpg', fullPage: true, quality: 84 })
  await o.getByRole('button', { name: 'Switch daylight mode' }).click()
  await o.getByText('Map view').click()
  await expect(o.locator('.leaflet-container')).toBeVisible()
  await o.evaluate(() => window.scrollTo(0, 0))
  await o.screenshot({ path: 'docs/screens/operator-day.jpg', fullPage: true, quality: 84 })
  await o.getByText('Offer to both').click()
  await expect(o.locator('li').last()).toContainText('offer')
  await Promise.all([refresh(a), refresh(b)])
  await Promise.all([a, b].map((p) => p.getByText('Accept offer').click()))
  await Promise.all([refresh(a), refresh(b)])
  await expect
    .poll(
      async () =>
        Number(await a.getByText('Confirm departure').isVisible()) +
        Number(await b.getByText('Confirm departure').isVisible()),
    )
    .toBe(1)
  const winner = (await a.getByText('Confirm departure').isVisible()) ? a : b
  await checkWidths(winner)
  await checkWidths(d)
  await d.context().setOffline(true)
  await winner.getByText('Confirm departure').click()
  await winner.getByLabel('Message', { exact: true }).fill('Fixture reply')
  await winner.getByText('Send message').click()
  await expect(winner.locator('.messages p')).toHaveCount(1)
  await d.context().setOffline(false)
  await refresh(d)
  await expect(d.locator('li').last()).toContainText('depart')
  await expect(d.locator('.messages p')).toHaveCount(1)
  await f.restart()
  await d.reload()
  await expect(d.locator('.messages p')).toHaveCount(1)
  await expect(d.locator('.messages')).toContainText('Fixture reply')
  await d.evaluate(() => window.scrollTo(0, 0))
  await d.screenshot({ path: 'docs/screens/case.jpg', fullPage: true, quality: 84 })
  await d.getByText('Create 10-minute status link').click()
  const shared = await browser.newPage()
  await shared.goto(await d.getByLabel('Status link').inputValue())
  await expect(shared.getByText('On the way')).toBeVisible()
  await expect(shared.getByText(/water tower/i)).toHaveCount(0)
  await d.getByText('Revoke link').click()
  await expect(d.getByLabel('Status link')).toHaveCount(0)
  await shared.reload()
  await expect(shared.getByText(/Link expired/)).toBeVisible()
  await shared.close()
  await winner.reload()
  await winner.getByText('Record arrival').click()
  await winner.getByLabel('Reason or completion outcome').fill('Wheel changed')
  await winner.getByText('Complete job').click()
  await expect(winner.locator('li').last()).toContainText('Wheel changed')
  for (const p of [a, b, d, o]) await p.close()
})
test('planner, sign-up, private copies and danger warning', async ({ page }) => {
  await page.goto(f.origin + '/trip')
  await page.getByRole('button', { name: 'Sample trip' }).click()
  await page.getByLabel('Search stations').fill('CCS2')
  await expect(page.locator('.choice')).toHaveCount(2)
  await page.getByText('View route map').click()
  await expect(page.locator('.leaflet-container')).toBeVisible()
  await page.getByRole('button', { name: 'My route' }).click()
  await page.getByLabel('Planned distance').fill('240')
  await page.getByLabel('Mileage').fill('15')
  await page.getByLabel('Fuel price').fill('100')
  await expect(page.getByText('16 L · ₹1,600')).toBeVisible()
  await page.getByLabel('Mileage').fill('0')
  await expect(page.getByText('Enter positive values')).toBeVisible()
  await checkWidths(page)
  await page.goto(f.origin + '/account')
  await page.locator('form').getByText('Sign up').click()
  await expect(page).toHaveURL(/signup$/)
  await page.getByLabel('Username').fill('fixture01')
  await page.getByLabel('Password').fill('fixture-pass-204')
  await page.getByRole('button', { name: 'Create driver account' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'demo.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.6\nfixture\n%%EOF'),
  })
  await page.locator('input[type=date]').fill('2020-01-01')
  await checkWidths(page)
  await page.getByText('Store personal copy').click()
  await expect(page.getByText(/Expired/)).toBeVisible()
  await page.goto(f.origin + '/spanner')
  await page.route('**/api/v1/spanner', (r) =>
    r.fulfill({
      json: {
        urgency: 'roadside',
        observation: 'The tyre looks flat.',
        uncertainty: 'The cause of the air leak is unclear.',
        question: 'Is the vehicle parked away from traffic?',
        summary: 'Inspect the tyre.',
      },
    }),
  )
  await page.getByLabel('What do you notice?').fill('The tyre is leaking air while parked.')
  await page.locator('input[name=agree]').check()
  await page.getByRole('button', { name: 'Request observation' }).click()
  await expect(page.getByText('The tyre looks flat.')).toBeVisible()
  await expect(page.getByText('Roadside assistance recommended')).toBeVisible()
  await expect(page.getByRole('paragraph').filter({ hasText: 'Inspect the tyre.' })).toBeVisible()
  await expect(page.getByText(/Seek human/)).toHaveCount(0)
  await page.getByLabel('What do you notice?').fill('Flat tyre with smoke and fire')
  await expect(page.getByRole('paragraph').filter({ hasText: 'Inspect the tyre.' })).toHaveCount(0)
  await expect(page.getByText(/Seek human/)).toBeVisible()
  await expect(page.getByText('Request observation')).toHaveCount(0)
})
