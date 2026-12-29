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
  await assert.rejects(forecast('Chennai', timeout), /timeout/)
  const result = await route('test', async () =>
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
    line: [
      [13, 80],
      [12, 79],
    ],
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
