import { test, expect } from '@playwright/test'
import { fixture } from '../fixture'
let env: Awaited<ReturnType<typeof fixture>>
test.beforeAll(async () => {
  env = await fixture(32484)
})
test.afterAll(async () => {
  await env?.close()
})
test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort())
})
test('no key, GPS denial, unavailable tiles and throttled search preserve manual inputs', async ({
  page,
}) => {
  await page.route('https://overpass-api.de/**', (r) =>
    r.fulfill({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' } }),
  )
  await page.goto(env.origin + '/trip')
  await expect(page.getByText('Routing unavailable. Enter distance manually.')).toBeVisible()
  await page.locator('#dgps').click()
  await expect(page.locator('#dstate')).toContainText('GPS unavailable')
  await page.getByLabel('Planned distance').fill('240')
  await page.locator('.dd-pane summary').click()
  await page.locator('.dd-pane input').fill('13.0827,80.2707')
  await page.locator('.dd-pane form button').click()
  await expect(page.locator('.dd-tile')).toBeVisible()
  await page.locator('#dstops').click()
  await expect(page.locator('.dd-results')).toContainText('Wait one minute')
  await expect(page.locator('#dstops')).toBeDisabled()
  await page.locator('.languages').selectOption('te')
  await expect(page.locator('html')).toHaveAttribute('lang', 'te')
  await expect(page.locator('.dd-pane input')).toHaveValue('13.0827,80.2707')
  await expect(page.locator('.planner h3')).toContainText('16 L')
  await page.goto(env.origin + '/help')
  await expect(page.locator('#lang')).toHaveValue('te')
  await page.locator('#fields input').first().fill('Test tower')
  await page.locator('#lang').selectOption('ta')
  await expect(page.locator('textarea')).toHaveValue(/Test tower/)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.locator('#lang')).toHaveValue('ta')
  await expect(page.locator('#fields input').first()).toHaveValue('')
})
test('stale and moving GPS, empty results, one explicit request and cleanup', async ({ page }) => {
  let count = 0
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        watchPosition(fn: PositionCallback) {
          window.addEventListener('message', (e) => {
            if (e.data.testFix)
              fn({
                timestamp: Date.now() - e.data.age,
                coords: { latitude: e.data.testFix, longitude: 78.4867, accuracy: 8 },
              } as GeolocationPosition)
          })
          return 0
        },
        clearWatch() {
          document.body.dataset.cleared = 'yes'
        },
      },
    })
  })
  await page.route('https://overpass-api.de/**', (r) => {
    count++
    return r.fulfill({ json: { elements: [] }, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.goto(env.origin + '/trip')
  const fix = (testFix: number, age = 0) =>
    page.evaluate((data) => window.postMessage(data, '*'), { testFix, age })
  await page.locator('#dgps').click()
  await fix(17, 60000)
  await expect(page.locator('#dstate')).toHaveText('Old GPS reading')
  await expect(page.locator('#dstops')).toBeDisabled()
  await fix(17.385)
  await page.locator('#dstops').click()
  await expect(page.locator('.dd-results')).toContainText('No mapped stops')
  await fix(17.39)
  await expect(page.locator('#dpoint')).toContainText('17.39000')
  await expect(page.locator('.dd-results')).toContainText('17.385')
  await page.getByRole('button', { name: 'Sample trip' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-cleared', 'yes')
  await fix(17.4)
  await expect(page.locator('.dd-loc')).toHaveCount(0)
  expect(count).toBe(1)
})
test('road geometry, coordinate order, manual distance recovery and preserved drafts', async ({
  page,
}) => {
  await page.route('**/api/v1/trip/providers', (r) => r.fulfill({ json: { route: true } }))
  let calls = 0
  await page.route('**/api/v1/trip/route', (r) => {
    const points = r.request().postDataJSON().coordinates
    expect(points).toEqual([
      [80.2707, 13.0827],
      [80.21, 12.55],
    ])
    return ++calls === 1
      ? r.fulfill({
          json: {
            km: 60,
            geometry: { type: 'LineString', coordinates: [points[0], [80.24, 12.89], points[1]] },
            received: Date.now(),
          },
        })
      : r.fulfill({ status: 503, json: { error: 'Routing unavailable. Enter distance manually.' } })
  })
  await page.goto(env.origin + '/trip')
  await page.getByLabel('Planned distance').fill('240')
  await page.locator('.dd-pane summary').click()
  await page.locator('.dd-pane input').fill('13.0827,80.2707')
  await page.locator('.dd-pane form button').click()
  await page.getByLabel('Destination coordinates').fill('12.55,80.21')
  const route = page.getByRole('button', { name: 'Get driving route' })
  await route.click()
  await expect(page.locator('.leaflet-overlay-pane path[stroke="#006459"]')).toHaveCount(1)
  await expect(page.getByLabel('Road distance')).toHaveValue('60')
  await expect(page.locator('.planner h3')).toContainText('4 L')
  await route.click()
  await expect(page.getByText('Routing unavailable. Enter distance manually.')).toBeVisible()
  await expect(page.getByLabel('Planned distance')).toHaveValue('240')
  await page.goto(env.origin + '/spanner')
  await page.getByLabel('Edit the description').fill('My own description')
  await page.locator('.languages').selectOption('te')
  await expect(page.locator('textarea').first()).toHaveValue('My own description')
})
