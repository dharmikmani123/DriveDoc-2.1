import './migration'
import './preview'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
function connected(s: ReturnType<typeof io>) {
  return new Promise<void>((resolve, reject) => {
    s.once('connect', resolve)
    s.once('connect_error', reject)
  })
}
import { io } from 'socket.io-client'
import { fixture } from './fixture'
import { litres, expiry, isRisk } from '../packages/contracts'
import { existsSync, readdirSync } from 'node:fs'
test('Fuel and Kolkata date boundaries', () => {
  assert.deepEqual(litres(240, 15, 100), { volume: 16, cost: 1600 })
  assert.throws(() => litres(200, 0, 80))
  const now = new Date('2026-02-28T18:30:00Z')
  assert.deepEqual(
    ['02-28', '03-01', '03-08', '03-31', '04-01'].map((s) => expiry('2026-' + s, now)),
    ['Expired', 'Due today', 'Due within 7 days', 'Due within 30 days', 'Current'],
  )
  for (const phrase of [
    'fire',
    'smoke',
    'high voltage',
    'injury',
    'fuel leak',
    'brake failure',
    'புகை',
    'మంట',
  ])
    assert.ok(isRisk(phrase))
})
test('isolated incident, auth, files, history and socket lifecycle', { timeout: 95000 }, async (t) => {
  const f = await fixture(32481)
  t.after(() => f.close())
  const base = f.origin + '/api/v1'
  async function user(username: string, registered = false) {
    let cookie = '',
      csrf = ''
    async function call(
      url: string,
      body?: unknown,
      expected = 200,
      key?: string,
      method = body === undefined ? 'GET' : 'POST',
    ) {
      const form = body instanceof FormData
      const r = await fetch(base + url, {
        method,
        headers: {
          origin: f.origin,
          cookie,
          'X-CSRF': csrf,
          ...(key ? { 'Idempotency-Key': key } : {}),
          ...(form ? {} : { 'Content-Type': 'application/json' }),
        },
        body: form ? body : JSON.stringify(body),
      })
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie
      const result = await r.json().catch(() => null)
      assert.equal(r.status, expected, url + ' ' + JSON.stringify(result)?.slice(0, 130))
      if (url === '/session') csrf = result.csrf
      return result
    }
    await call('/session')
    await call(
      registered ? '/auth/register' : '/auth/demo',
      registered ? { username, password: 'sample-password' } : { username },
    )
    await call('/session')
    function socket() {
      return io(f.origin, {
        transports: ['websocket'],
        auth: { csrf },
        extraHeaders: { Origin: f.origin, Cookie: cookie },
        reconnection: false,
      })
    }
    return { call, socket }
  }
  const [d, o, a, b, one, two] = await Promise.all([
    user('driver'),
    user('desk'),
    user('ravi'),
    user('nila'),
    user('alice', true),
    user('bravo', true),
  ])
  const pinPair = {
    coordinates: [
      [80.27, 13.08],
      [79.81, 11.94],
    ],
  }
  await d.call(
    '/trip/route',
    {
      coordinates: [
        [13, 181],
        [0, 0],
      ],
    },
    400,
  )
  await d.call('/trip/route', pinPair, 503)
  assert.equal(
    (
      await fetch(base + '/trip/route', {
        method: 'POST',
        body: JSON.stringify(pinPair),
        headers: { 'Content-Type': 'application/json' },
      })
    ).status,
    403,
  )
  for (const route of [
    '/uploads/sample.jpg',
    '/api/messages',
    '/main.js',
    '/test-api.html',
    '/api/v1/unknown',
    '/assets/missing.js',
  ])
    assert.equal((await fetch(f.origin + route)).status, 404)
  assert.equal((await fetch(f.origin + '/trafics.html', { redirect: 'manual' })).status, 308)
  assert.match((await fetch(f.origin + '/help.js')).headers.get('content-type')!, /javascript/)
  const key = randomUUID(),
    data = { consent: true, captured: Date.now() }
  await d.call('/cases', { ...data, captured: Date.now() - 920000 }, 409, randomUUID())
  const [first, retry] = await Promise.all([
    d.call('/cases', data, 200, key),
    d.call('/cases', data, 200, key),
  ])
  assert.equal(first._id, retry._id)
  assert.equal((await d.call('/cases')).length, 1)
  await d.call('/cases', { ...data, summary: 'different' }, 409, key)
  const path = '/cases/' + first._id
  await one.call(path, undefined, 403)
  await one.call('/cases', undefined, 403)
  await a.call(path, undefined, 403)
  const step = (u: typeof d, action: string, version: number, expected = 200) =>
    u.call(
      path + '/events',
      { action, version, targets: ['ravi', 'nila'], reason: 'Test fixture' },
      expected,
    )
  await step(d, 'review', 0, 403)
  await step(o, 'review', 0)
  await step(o, 'offer', 1, 409)
  await step(d, 'correct', 1)

  await f.client.query("UPDATE drivedoc.users SET available=false WHERE username='nila'")
  await step(o, 'offer', 2, 409)
  await f.client.query("UPDATE drivedoc.users SET available=true WHERE username='nila'")
  await step(o, 'offer', 2)
  assert.equal((await b.call('/cases'))[0].location, undefined)
  const socket = d.socket()
  t.after(() => {
    socket.disconnect()
  })
  await connected(socket)
  const watch = { caseId: first._id }
  assert.equal((await socket.timeout(2500).emitWithAck('watch', watch)).ok, true)
  const denied = a.socket()
  t.after(() => {
    denied.disconnect()
  })
  await connected(denied)
  assert.equal((await denied.timeout(2500).emitWithAck('watch', watch)).ok, false)
  const race = await Promise.allSettled([step(a, 'accept', 3), step(b, 'accept', 3)])
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1)
  assert.match(
    String((race.find((x) => x.status === 'rejected') as PromiseRejectedResult).reason),
    /409|Case changed|Already updated/,
  )
  const winner = (await d.call(path)).assigned === 'nila' ? b : a
  const message = { mid: randomUUID(), text: 'I am here' }
  const ack = await socket.timeout(3000).emitWithAck('send', { ...watch, message })
  assert.equal(ack.mid, message.mid)
  await d.call(path + '/chat', message)
  assert.equal((await d.call(path + '/chat')).length, 1)
  await step(winner, 'depart', 4)
  await step(o, 'reassign', 5)
  await winner.call(path, undefined, 403)
  await step(o, 'offer', 6)
  await step(b, 'decline', 7)
  await step(b, 'accept', 8, 409)
  await f.client.query("UPDATE drivedoc.incidents SET state=jsonb_set(state,'{deadline}','1')")
  await step(a, 'accept', 8, 409)
  await step(o, 'expire', 8)
  await step(o, 'offer', 9)
  await step(d, 'cancel', 10)
  await step(a, 'accept', 10, 409)
  const token = (await d.call(path + '/share', { revoke: false })).token
  assert.deepEqual(Object.keys(await two.call('/status', { token })).sort(), [
    'status',
    'until',
    'updated',
  ])
  await d.call(path + '/share', { revoke: true })
  await two.call('/status', { token }, 404)
  const live = (await d.call(path + '/share', { revoke: false })).token
  await f.client.query('UPDATE drivedoc.incidents SET share_until=1')
  await two.call('/status', { token: live }, 404)
  function form(ok = true) {
    const form = new FormData()
    form.append(
      'file',
      new Blob([ok ? '%PDF-1.7\nfixture\n%%EOF' : 'plain text'], { type: 'application/pdf' }),
      'copy.pdf',
    )
    form.append('expiry', '2025-12-31')
    return form
  }
  const dir = '.work/test/' + f.db
  await one.call('/files', form(false), 400)
  assert.ok(existsSync(dir))
  assert.deepEqual(readdirSync(dir), ['session.key'])
  // Force a metadata failure after the byte write in this isolated database.
  await f.client.query('ALTER TABLE drivedoc.files ADD CONSTRAINT reject_test CHECK (false)')
  await one.call('/files', form(), 500)
  assert.deepEqual(readdirSync(dir), ['session.key'])
  await f.client.query('ALTER TABLE drivedoc.files DROP CONSTRAINT reject_test')
  const file = await one.call('/files', form())
  const url = '/files/' + file._id
  assert.equal((await two.call('/garage')).documents.length, 0)
  await two.call(url, undefined, 403)
  await o.call(url, undefined, 403)
  await two.call(url, { done: true }, 403, undefined, 'PATCH')
  await two.call(url, undefined, 403, undefined, 'DELETE')
  await one.call(url)
  await f.client.query('UPDATE drivedoc.files SET quarantine=true WHERE _id=$1', [file._id])
  await one.call(url, undefined, 403)
  assert.equal((await f.client.query('SELECT count(*)::int AS n FROM drivedoc.cleanup')).rows[0].n, 0)
  await one.call(url, undefined, 200, undefined, 'DELETE')
  await one.call('/spanner', { text: 'tyre', consent: 'yes' }, 503)
  assert.equal((await one.call('/spanner', { text: 'fire' })).risk, true)
  await d.call('/auth/logout', {})
  assert.equal((await socket.timeout(3000).emitWithAck('watch', watch)).ok, false)
  await d.call('/cases', undefined, 401)
  await f.restart()
  assert.equal((await o.call(path + '/chat')).length, 1)
  assert.equal((await o.call(path)).status, 'cancelled')
})
