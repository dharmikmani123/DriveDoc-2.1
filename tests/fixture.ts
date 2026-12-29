import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from 'pg'
import { rmSync } from 'node:fs'
import path from 'node:path'
export async function fixture(port: number, demo = true) {
  const db = 'drivedoc_test_' + randomBytes(8).toString('hex')
  const origin = 'http://localhost:' + port
  const base = new URL(
    process.env.TEST_DATABASE_URL || 'postgresql://postgres:local-only@127.0.0.1:54322/postgres',
  )
  if (
    !['localhost', '127.0.0.1'].includes(base.hostname) ||
    base.pathname !== '/postgres' ||
    base.search ||
    !['postgresql:', 'postgres:'].includes(base.protocol)
  )
    throw Error('A local test server is required')
  const admin = new Client({ connectionString: base.href })
  await admin.connect()
  await admin.query('CREATE DATABASE ' + db)
  base.pathname = '/' + db
  const uri = base.href
  const env = {
    ...process.env,
    PORT: String(port),
    ORIGIN: origin,
    DATABASE_URL: uri,
    DB_SCHEMA: 'drivedoc',
    MIGRATION_DATABASE_URL: '',
    SESSION_SECRET: '',
    RENDER: 'false',
    SUPABASE_STORAGE_KEY: '',
    NODE_ENV: 'test',
    DEMO: String(demo),
    ENABLE_AI: 'false',
    ORS_API_KEY: '',
    PHOTON_URL: '',
    OSRM_URL: '',
    OVERPASS_URL: '',
    GEMINI_API_KEY: '',
    ENABLE_WEATHER: 'false',
    PRIVATE_DIR: '.work/test',
    BIND_HOST: '127.0.0.1',
  }
  const client = new Client({ connectionString: uri })
  await client.connect()
  for (let i = 0; i < 2; i++)
    execFileSync(process.execPath, ['.server/scripts/migrate.js'], { env, windowsHide: true })
  if (demo)
    execFileSync(process.execPath, ['.server/scripts/demo.js', 'seed'], { env, windowsHide: true })
  async function start() {
    const proc = spawn(process.execPath, ['server.js'], {
      env,
      stdio: ['ignore', 'ignore', 'inherit'],
      windowsHide: true,
    })
    for (let i = 0; i < 150; i++) {
      if (proc.exitCode !== null) throw Error('Server failed')
      if (
        await fetch(origin + '/ready')
          .then((r) => r.ok)
          .catch(() => false)
      )
        return proc
      await delay(100)
    }
    proc.kill()
    throw Error('Server timeout')
  }
  let server = await start()
  async function stop() {
    if (server.exitCode === null) {
      const done = once(server, 'exit')
      server.kill()
      await done
    }
  }
  return {
    origin,
    client,
    db,
    uri,
    async restart() {
      await stop()
      server = await start()
    },
    async close() {
      await stop()
      await client.end()
      if (/^drivedoc_test_[a-f0-9]{16}$/.test(db)) {
        await admin.query('DROP DATABASE ' + db + ' WITH (FORCE)')
        rmSync(path.resolve('.work/test', db), { recursive: true, force: true })
      }
      await admin.end()
    },
  }
}
