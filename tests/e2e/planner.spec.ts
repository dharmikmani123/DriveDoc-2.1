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
  await page.route('**/api/v1/trip/stops', (r) =>
    r.fulfill({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' } }),
  )
  await page.goto(env.origin + '/trip')
  await expect(page.getByText('Routing unavailable. Enter distance manually.')).toBeVisible()
  await page.locator('#dgps').click()
  await expect(page.locator('#dstate')).toContainText('GPS unavailable')
  await page.getByLabel('Planned distance').fill('240')
  await page.getByLabel('Mileage').fill('15')
  await page.getByLabel('Fuel price').fill('100')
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
  await page.route('**/api/v1/trip/stops', (r) => {
    count++
    return r.fulfill({ json: { stops: [] }, headers: { 'Access-Control-Allow-Origin': '*' } })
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
  await page.getByRole('link', { name: 'My garage' }).click()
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
  await page.getByLabel('Mileage').fill('15')
  await page.getByLabel('Fuel price').fill('100')
  await page.locator('.dd-pane summary').click()
  await page.locator('.dd-pane input').fill('13.0827,80.2707')
  await page.locator('.dd-pane form button').click()
  await page.getByLabel('Destination city').fill('12.55,80.21')
  const route = page.getByRole('button', { name: 'Get driving route' })
  await route.click()
  await expect(page.locator('.leaflet-overlay-pane path[stroke="#006459"]')).toHaveCount(1)
  await expect(page.getByLabel('Road distance')).toHaveValue('60')
  await expect(page.locator('.planner h3')).toContainText('4 L')
  await route.click()
  await expect(page.getByText('Routing unavailable. Enter distance manually.')).toBeVisible()
  await expect(page.getByLabel('Planned distance')).toHaveValue('240')
  await page.goto(env.origin + '/spanner')
  await page.getByLabel('What do you notice?').fill('My own description')
  await page.locator('.languages').selectOption('te')
  await expect(page.locator('textarea').first()).toHaveValue('My own description')
})

test('city pair displays a road and filters map results, editing clears stale results', async ({
  page,
}) => {
  await page.route('**/api/v1/trip/providers', (r) =>
    r.fulfill({ json: { route: true, forecast: false } }),
  )
  await page.route('**/api/v1/trip/places', (r) => {
    const name = r.request().postDataJSON().name
    return r.fulfill({
      json: [
        {
          label: name + ', India',
          coordinates: name === 'Madurai' ? [78.11, 9.92] : [77.97, 10.36],
        },
      ],
    })
  })
  await page.route('**/api/v1/trip/route', (r) => {
    const { coordinates } = r.request().postDataJSON()
    expect(coordinates).toEqual([
      [78.11, 9.92],
      [77.97, 10.36],
    ])
    return r.fulfill({
      json: {
        id: 'test',
        km: 66,
        engine: 'OSRM',
        received: Date.now(),
        geometry: { type: 'LineString', coordinates },
      },
    })
  })
  await page.route('**/api/v1/trip/stops', (r) =>
    r.fulfill({
      json: {
        received: Date.now(),
        stops: [
          { id: '1', name: 'Test pump', lat: 10, lon: 78.1, kind: 'fuel', at: 12, offset: 0.2 },
          {
            id: '2',
            name: 'Test charger',
            lat: 10.18,
            lon: 78.02,
            kind: 'ev',
            at: 39,
            offset: 0.1,
          },
        ],
      },
    }),
  )
  await page.goto(env.origin + '/trip')
  await page.getByLabel('Source city').fill('Madurai')
  await page.getByLabel('Destination city').fill('Dindigul')
  await page.getByRole('button', { name: 'Get driving route' }).click()
  await expect(page.locator('.stoplist button')).toHaveCount(2)
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(5)
  const map = page.locator('.dd-canvas')
  const road = map.locator('path[stroke="#006459"]')
  const source = page.getByLabel('Source city')
  const destination = page.getByLabel('Destination city')
  const preserve = async () => {
    await expect(source).toHaveValue('Madurai, India')
    await expect(destination).toHaveValue('Dindigul, India')
    await expect(page.getByLabel('Road distance')).toHaveValue('66')
    await expect(page.locator('.stoplist button')).toHaveCount(2)
    await expect(road).toHaveCount(1)
  }
  const pos = { x: 110, y: 135 }
  await map.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await map.click({ position: pos })
  await preserve()
  // Read the actual tile zoom level from Leaflet's visible DOM.
  const zoom = () =>
    map
      .locator('img.leaflet-tile')
      .first()
      .evaluate((el: HTMLImageElement) => Number(new URL(el.src).pathname.split('/')[1]))
  const start = await zoom()
  await map.dblclick({ position: pos })
  await expect.poll(zoom).toBe(start + 1)
  await map.locator('.leaflet-control-zoom-out').click()
  await expect.poll(zoom).toBe(start)
  await map.locator('.leaflet-control-zoom-in').click()
  await expect.poll(zoom).toBe(start + 1)
  await map.hover({ position: pos })
  await page.mouse.wheel(0, 60)
  await expect.poll(zoom).toBeLessThan(start + 1)
  const rect = (await map.boundingBox())!
  await page.mouse.move(rect.x + 110, rect.y + 130)
  await page.mouse.down()
  await page.mouse.move(rect.x + 190, rect.y + 190, { steps: 12 })
  await page.mouse.up()
  await preserve()
  await page.locator('#dpick').click()
  await map.click({ position: pos })
  await preserve()
  await page.keyboard.press('Escape')
  await expect(page.locator('#dconfirm')).toBeHidden()
  await preserve()

  await page.getByRole('button', { name: 'EV charging', exact: true }).click()
  await expect(page.locator('.stoplist button')).toHaveCount(1)
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(4)
  await page.getByText('Test charger').click()
  await page.getByLabel('Destination city').fill('Salem')
  await expect(page.locator('.stoplist')).toHaveCount(0)
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(0)
})

test('touch map taps preserve cities until a source is confirmed', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  try {
    await page.route('https://tile.openstreetmap.org/**', (r) => r.abort())
    await page.goto(env.origin + '/trip')
    const from = page.getByLabel('Source city')
    const to = page.getByLabel('Destination city')
    await from.fill('Hyderabad')
    await to.fill('Vijayawada')
    await page.locator('#dmap').tap()
    const canvas = page.locator('.dd-canvas')
    await canvas.tap({ position: { x: 100, y: 120 } })
    await expect(from).toHaveValue('Hyderabad')
    await page.locator('#dpick').tap()
    await page.locator('#dcancel').tap()
    await expect(from).toHaveValue('Hyderabad')
    await page.locator('#dpick').tap()
    const preview = page.locator('#dpreview')
    const before = await preview.innerText()
    await canvas.tap({ position: { x: 90, y: 105 } })
    await expect(preview).not.toHaveText(before)
    const selected = await preview.innerText()
    await expect(from).toHaveValue('Hyderabad')
    await page.locator('#dconfirm').tap()
    await expect(from).toHaveValue(selected)
    await expect(to).toHaveValue('Vijayawada')
    await canvas.tap({ position: { x: 120, y: 120 } })
    await expect(from).toHaveValue(selected)
  } finally {
    await page.close()
  }
})
