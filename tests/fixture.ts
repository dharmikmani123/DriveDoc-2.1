import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { MongoClient } from 'mongodb'
import { rmSync } from 'node:fs'
import path from 'node:path'
export async function fixture(port: number) {
  const db = 'drivedoc_test_' + randomBytes(8).toString('hex')
  const origin = 'http://localhost:' + port
  const uri = 'mongodb://127.0.0.1:27017/' + db
  const env = {
    ...process.env,
    PORT: String(port),
    ORIGIN: origin,
    DRIVEDOC_URI: uri,
    NODE_ENV: 'test',
    DEMO: 'true',
    ENABLE_AI: 'false',
    ORS_API_KEY: '',
    ENABLE_WEATHER: 'false',
    PRIVATE_DIR: '.work/test',
    BIND_HOST: '127.0.0.1',
  }
  const client = await new MongoClient(uri).connect()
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
      if (/^drivedoc_test_[a-f0-9]{16}$/.test(db) && client.db().databaseName === db) {
        await client.db().dropDatabase()
        rmSync(path.resolve('.work/test', db), { recursive: true, force: true })
      }
      await client.close()
    },
  }
}
