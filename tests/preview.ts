import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fixture } from './fixture'
import { settings, target } from '../apps/api/settings'
import { storage } from '../apps/api/object-store'

test('preview enforces the pooler role, project, origin, schema and TLS', () => {
  const ref = 'x'.repeat(20)
  const env = {
    NODE_ENV: 'production',
    DEMO: 'false',
    DB_SCHEMA: 'drivedoc',
    SUPABASE_PROJECT_REF: ref,
    SUPABASE_URL: 'https://' + ref + '.supabase.co',
    SUPABASE_STORAGE_KEY: 'sb_secret_' + randomUUID(),
    SUPABASE_BUCKET: 'drivedoc-private',
    SESSION_SECRET: randomUUID(),
    RENDER_EXTERNAL_URL: 'https://example.onrender.com',
    DATABASE_URL:
      'postgresql://drivedoc_runtime.' +
      ref +
      ':' +
      randomUUID() +
      '@aws-1-ap-south-1.pooler.supabase.com:5432/postgres',
  }
  const cfg = settings(env)
  assert.equal(cfg.demo, false)
  assert.equal(cfg.options.max, 4)
  assert.deepEqual(cfg.options.ssl, { rejectUnauthorized: true })
  const admin = env.DATABASE_URL.replace('drivedoc_runtime', 'postgres')
  assert.equal(target({ ...env, MIGRATION_DATABASE_URL: admin }, true).db, 'postgres')
  for (const changes of [
    { DEMO: 'true' },
    { SUPABASE_PROJECT_REF: 'y'.repeat(20) },
    { DB_SCHEMA: 'public' },
    { ORIGIN: 'http://localhost:3000' },
    { SESSION_SECRET: '' },
    { ENABLE_AI: 'true' },
    { MIGRATION_DATABASE_URL: admin },
    { DATABASE_URL: admin },
    { DATABASE_URL: env.DATABASE_URL + '?sslmode=disable' },
    { DATABASE_URL: env.DATABASE_URL.replace('5432', '6543') },
    { SUPABASE_URL: 'https://example.org' },
    { SUPABASE_STORAGE_KEY: '' },
  ])
    assert.throws(() => settings({ ...env, ...changes }))
})

test('server-only storage checks visibility, uses opaque paths and refuses redirects', async () => {
  const bucket = 'drivedoc-private',
    url = 'https://example.invalid',
    key = 'sb_secret_' + randomUUID()
  const options = { prod: true, dir: '', url, key, bucket }
  const calls: string[] = []
  const id = randomUUID()
  const mock: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('apikey'), key)
    assert.equal(headers.has('Authorization'), false)
    assert.equal(init?.redirect, 'error')
    assert.ok(String(input).startsWith(url + '/storage/v1/'))
    calls.push(init?.method + ' ' + String(input).split('/storage/v1/')[1])
    if (init?.method === 'DELETE') assert.deepEqual(JSON.parse(String(init.body)), { prefixes: [id] })
    if (init?.method === 'POST') assert.equal(headers.get('content-type'), 'application/pdf')
    return String(input).endsWith('/' + id)
      ? new Response('bytes')
      : Response.json({ id: bucket, public: false })
  }
  const store = storage(options, mock)
  await store.verify()
  await store.put(id, Buffer.from('bytes'), 'application/pdf')
  assert.equal((await store.get(id)).toString(), 'bytes')
  await store.remove(id)
  assert.deepEqual(calls, [
    'GET bucket/' + bucket,
    'POST object/' + bucket + '/' + id,
    'GET object/authenticated/' + bucket + '/' + id,
    'DELETE object/' + bucket,
  ])
  await assert.rejects(
    storage(options, async () => Response.json({ id: bucket, public: true })).verify(),
    /private bucket/,
  )
  await assert.rejects(
    storage(options, async () => new Response(null, { status: 403 })).put(
      id,
      Buffer.alloc(0),
      'application/pdf',
    ),
    /unavailable/,
  )
})

test('empty preview with demo disabled persists auth and garage, rejects a wrong schema version', async (t) => {
  const f = await fixture(32485, false)
  t.after(() => f.close())
  let cookie = '',
    csrf = ''
  async function call(path: string, body?: unknown, expected = 200) {
    const r = await fetch(f.origin + '/api/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Origin: f.origin, Cookie: cookie, 'X-CSRF': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(r.status, expected, path)
    const next = r.headers.get('set-cookie')
    if (next) cookie = next.split(';')[0]
    const data = await r.json()
    if (data.csrf) csrf = data.csrf
    return data
  }
  assert.equal((await call('session')).demo, false)
  const first = cookie
  await call('auth/demo', { username: 'driver' }, 403)
  const account = { username: 'preview_driver', password: randomUUID() }
  await call('auth/register', account)
  assert.notEqual(cookie, first)
  await call('session')
  await call('vehicles', { name: 'Test car', fuel: 'Petrol' })
  await f.restart()
  assert.equal((await call('garage')).vehicles[0].name, 'Test car')
  await call('auth/logout', {})
  await call('garage', undefined, 401)
  await call('session')
  await call('auth/login', account)
  assert.equal((await call('garage')).vehicles.length, 1)
  const providers = await call('trip/providers')
  for (const k of ['forecast', 'cities', 'route', 'stops']) assert.equal(providers[k], false)
  await f.client.query('INSERT INTO drivedoc.schema_version(version) VALUES (2)')
  assert.equal((await fetch(f.origin + '/ready')).status, 503)
  assert.equal((await fetch(f.origin + '/live')).status, 200)
})
