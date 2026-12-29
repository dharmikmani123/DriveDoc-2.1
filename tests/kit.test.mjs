import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePoint, valid, mountLocation } from '../apps/web/location.mjs'
import { rollAngle, setRoll } from '../apps/web/rolling.mjs'
import { translate, strings } from '../apps/web/strings.mjs'
test('Four hubs rotate once per circumference, with fixed axle direction', () => {
  const r = 0.34,
    pivots = Array.from({ length: 4 }, () => ({ rotation: { x: 0, y: 0.05, z: 0 } }))
  for (const turns of [0, 0.5, 1, 1, -1, 12.1]) {
    setRoll(pivots, turns * 2 * Math.PI * r, r)
    for (const { rotation: v } of pivots) {
      assert(Math.abs(v.x + 2 * Math.PI * turns) < 1e-10)
      assert.equal(v.y, 0.05)
      assert.equal(v.z, 0)
    }
  }
  assert.throws(() => rollAngle(1, 0))
  assert.equal(rollAngle(0.4, 0.4, 1), 1)
})
test('Coordinate input allows zero and rejects malformed values', () => {
  for (const s of ['0,', '1e3,45', '90.1,0', '+91,52', '23,181', '12,NaN', ',', '2,4,6'])
    assert.equal(parsePoint(s), null)
  assert.equal(valid(0, 0), true)
  assert.deepEqual(parsePoint(' 17.38, 78.5 '), { lat: 17.38, lng: 78.5 })
})
test('Three translations per key', () => {
  for (const [key, line] of Object.entries(strings)) {
    assert.equal(line.length, 3)
    assert.match(translate('te', key), /[\u0c00-\u0c7f]/)
    assert.match(translate('ta', key), /[\u0b80-\u0bff]/)
  }
})
test('GPS, stale updates, tile failure, explicit POIs, language switch, manual override and cleanup using test doubles', async () => {
  const nodes = {},
    create = () => ({
      children: [],
      classList: { add() {}, remove() {} },
      setAttribute() {},
      append(x) {
        this.children.push(x)
      },
      replaceChildren() {
        this.children = []
      },
    })
  const q = (s) => (nodes[s] ??= create())
  const root = { ...create(), querySelector: q, querySelectorAll: () => [] }
  globalThis.document = { addEventListener() {}, removeEventListener() {}, createElement: create }
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  globalThis.isSecureContext = true
  let success,
    fail,
    clears = 0,
    calls = 0
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition(ok, bad) {
        success = ok
        fail = bad
        return 0
      },
      clearWatch(id) {
        assert.equal(id, 0)
        clears++
      },
    },
  })
  globalThis.fetch = async (url, options) => {
    calls++
    assert.match(options.body.get('data'), /around:4000,17.385,78.487/)
    return {
      ok: true,
      json: async () => ({
        elements: [
          { lat: 17.39, lon: 78.49, tags: { amenity: 'fuel', name: '<test>' } },
          { center: { lat: 17.38, lon: 78.48 }, tags: { amenity: 'charging_station' } },
        ],
      }),
    }
  }
  const hooks = {}
  function stub() {
    return {
      setView() {
        return this
      },
      fitBounds() {},
      on(key, fn) {
        hooks[key] = fn
      },
      addTo() {
        return this
      },
      clearLayers() {},
      bindTooltip() {
        return this
      },
      setLatLng() {},
      bringToFront() {},
      remove() {},
      getZoom() {
        return 14
      },
    }
  }
  const L = { map: stub, tileLayer: stub, circleMarker: stub, layerGroup: stub, circle: stub }
  const app = mountLocation(root, L)
  try {
    assert.equal(calls, 0)
    q('#dgps').onclick()
    fail()
    assert.match(q('#dstate').textContent, /unavailable/)
    q('#dgps').onclick()
    const fix = (lat, time) =>
      success({ coords: { latitude: lat, longitude: 78.4867, accuracy: 18 }, timestamp: time })
    const now = Date.now()
    fix(17, now - 60000)
    assert(q('#dstops').disabled)
    fix(17.385, now)
    fix(15, now - 80000)
    assert.equal(q('#dpoint').textContent, '17.38500, 78.48670')
    hooks.tileerror()
    assert.equal(q('.dd-tile').hidden, false)
    await q('#dstops').onclick()
    assert.equal(calls, 1)
    assert.equal(q('ol').children.length, 2)
    assert.match(q('ol').children[0].children[0].textContent, /<test>/)
    app.language('te')
    assert.match(q('#dgps').textContent, /ఆపండి/)
    q('input').value = '0,0'
    q('form').onsubmit({ preventDefault() {} })
    fix(18, now + 1)
    assert.equal(q('#dpoint').textContent, '0.00000, 0.00000')
    assert.equal(clears, 2)
    q('#dgps').onclick()
  } finally {
    app.dispose()
  }
  assert.equal(clears, 3)
})
