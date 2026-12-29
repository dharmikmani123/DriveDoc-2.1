import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { forecast, route } from '../apps/api/trip'
test('provider timeout and coordinate order', async () => {
  const timeout = async () => {
    throw new DOMException('Request timeout', 'TimeoutError')
  }
  await assert.rejects(forecast([80, 13], timeout), /timeout/)
  const result = await route(
    'test',
    async () =>
      Response.json({
        features: [
          {
            properties: { summary: { distance: 240000 } },
            geometry: {
              type: 'LineString',
              coordinates: [
                [80, 13],
                [79, 12],
              ],
            },
          },
        ],
      }),
    [
      [80, 13],
      [79, 12],
    ],
  )
  assert.deepEqual(result, {
    km: 240,
    geometry: {
      type: 'LineString',
      coordinates: [
        [80, 13],
        [79, 12],
      ],
    },
  })
})
test('reversible offline quarantine', () => {
  fs.mkdirSync('.work', { recursive: true })
  const base = fs.mkdtempSync(path.resolve('.work', 'copy-'))
  const src = path.join(base, 'source'),
    records = path.join(base, 'export.json'),
    out = path.join(base, 'private'),
    restore = path.join(base, 'restore')
  fs.mkdirSync(src)
  fs.writeFileSync(path.join(src, 'example.pdf'), 'fixture')
  fs.writeFileSync(
    records,
    JSON.stringify([
      { fileUrl: '/uploads/example.pdf', type: 'other' },
      { fileUrl: '/uploads/missing.pdf' },
    ]),
  )
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ['.server/scripts/inventory.js', ...args]).toString()
  assert.equal(JSON.parse(run('dry', src, records)).missing, 1)
  run('copy', src, records, out)
  run('restore', out, restore)
  assert.deepEqual(
    fs.readFileSync(path.join(src, 'example.pdf')),
    fs.readFileSync(path.join(restore, 'example.pdf')),
  )
  assert.deepEqual(fs.readFileSync(records), fs.readFileSync(path.join(restore, 'records.json')))
  fs.rmSync(base, { recursive: true, force: true })
})

import { places, stations } from '../apps/api/trip'
import { corridor } from '../apps/api/corridor'
import { observe } from '../apps/api/gemini'

test('city lookup, OSRM geometry and nearby charging and fuel ordered along the road', async () => {
  const match = await places(
    'Town',
    async (url) => {
      assert.equal(new URL(String(url)).searchParams.get('q'), 'Town')
      return Response.json({
        features: ['gb', 'in', 'in'].map((countrycode) => ({
          properties: { countrycode, name: countrycode, osm_value: 'town' },
          geometry: { coordinates: [80, 13] },
        })),
      })
    },
    'https://example.org/',
  )
  assert.deepEqual(
    match.map((p) => p.label),
    ['in', 'gb'],
  )
  const road = await route(
    '',
    async (url) => {
      assert.match(String(url), /80.000000,13.000000;80.100000,13.100000/)
      return Response.json({
        routes: [
          {
            distance: 22400,
            geometry: {
              type: 'LineString',
              coordinates: [
                [80, 13],
                [80, 13.05],
                [80, 13.1],
                [80.1, 13.1],
              ],
            },
          },
        ],
      })
    },
    [
      [80, 13],
      [80.1, 13.1],
    ],
    undefined,
    'https://example.org/',
  )
  const path = corridor(road.geometry.coordinates)
  assert.deepEqual(path, [
    [80, 13],
    [80, 13.1],
    [80.1, 13.1],
  ])
  const r = await stations(
    path,
    road.km,
    async (url) => {
      assert.match(
        new URL(String(url)).searchParams.get('data')!,
        /\(12\.98,79\.98,13\.12,80\.12\)/,
      )
      const pump = { type: 'node', id: 5, lat: 13.1, lon: 80.09, tags: { amenity: 'fuel' } }
      return Response.json({
        elements: [
          pump,
          pump,
          { ...pump, id: 6, lat: 13.05 },
          {
            type: 'way',
            id: 9,
            center: { lat: 13.03, lon: 80.001 },
            tags: { amenity: 'charging_station' },
          },
        ],
      })
    },
    'https://example.org/',
  )
  assert.deepEqual(
    r.stops.map((s) => s.kind),
    ['ev', 'fuel'],
  )
  assert.ok(r.stops[0].at < r.stops[1].at)
  await assert.rejects(
    stations(
      path,
      road.km,
      async () => Response.json({ remark: 'timeout', elements: [] }),
      'https://example.org/',
    ),
  )
})
test('Smart Spanner sends the original evidence and language, validates output and blocks hazards', async () => {
  const parts = [{ text: 'A faint tick every three seconds when idling' }]
  const response = {
    observation: 'An intermittent tick',
    question: 'When did it start?',
    uncertainty: 'Cause unknown',
    summary: 'Check idle noise',
  }
  const result = await observe(parts, 'te', async (request) => {
    assert.deepEqual(request.contents, [{ role: 'user', parts }])
    assert.match(String(request.config?.systemInstruction), /Telugu/)
    return { text: JSON.stringify({ ...response, urgency: 'inspection' }) }
  })
  assert.deepEqual(result, { ...response, urgency: 'inspection' })
  assert.deepEqual(
    await observe(parts, 'ta', async () => ({
      text: JSON.stringify({ ...response, urgency: 'emergency' }),
    })),
    { risk: true },
  )
  await assert.rejects(observe(parts, 'en', async () => ({ text: '{}' })))
})

test('station fallback retries an outage once and respects rate limits', async () => {
  const called: string[] = []
  const first = 'https://primary.example/'
  const second = 'https://secondary.example/'
  const result = await stations(
    [[80, 13]],
    0,
    async (url) => {
      called.push(new URL(String(url)).origin)
      return called.length === 1
        ? new Response(null, { status: 504 })
        : Response.json({ elements: [] })
    },
    first,
    second,
  )
  assert.deepEqual(called, ['https://primary.example', 'https://secondary.example'])
  assert.deepEqual(result.stops, [])
  let count = 0
  await assert.rejects(
    stations(
      [[80, 13]],
      0,
      async () => {
        count++
        return new Response(null, { status: 429 })
      },
      first,
      second,
    ),
    /limited/,
  )
  assert.equal(count, 1)
})

import { isRisk } from '../packages/contracts'
test('a parked flat tyre can receive an explanation, but an additional emergency wins', async () => {
  for (const text of [
    'flat tyre',
    'My tyre is leaking air',
    'The tire has an air leak',
    'Flat tyre, no injuries',
    'டயரில் காற்று கசிவு',
    'టైరు గాలి లీక్',
  ])
    assert.equal(isRisk(text), false, text)
  for (const text of [
    'Flat tyre and smoke',
    'tyre air leak with fuel leak',
    'flat tire, stopped in a live lane',
    'flat tyre and a passenger is injured',
    'flat tyre and brake failure',
    'டயரில் காற்று கசிவு, புகை',
    'టైరు గాలి లీక్ మంట',
  ])
    assert.equal(isRisk(text), true, text)
  const evidence = [
    { text: 'My car is parked. What does the wheel look like?' },
    { inlineData: { mimeType: 'image/jpeg', data: 'test' } },
  ]
  const response = {
    observation: 'The tyre looks flat.',
    question: 'Is it parked away from traffic?',
    uncertainty: 'The source of the air leak is unclear.',
    summary: 'Inspect tyre pressure and check for leaks.',
    urgency: 'roadside',
  }
  assert.deepEqual(
    await observe(evidence, 'en', async (req) => {
      assert.deepEqual(req.contents, [{ role: 'user', parts: evidence }])
      assert.match(String(req.config?.systemInstruction), /flat tyre/i)
      return { text: JSON.stringify(response) }
    }),
    response,
  )
  assert.deepEqual(
    await observe(evidence, 'en', async () => ({ text: JSON.stringify({ urgency: 'emergency' }) })),
    { risk: true },
  )
  await assert.rejects(
    observe(evidence, 'en', async () => ({
      text: JSON.stringify({ ...response, urgency: 'unknown' }),
    })),
  )
})
