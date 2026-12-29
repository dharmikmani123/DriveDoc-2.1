import 'dotenv/config'
import { z } from 'zod'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(process.env.PORT || 3000)
const prod = process.env.NODE_ENV === 'production'
const demo = !prod && z.enum(['true', 'false']).parse(process.env.DEMO || 'true') === 'true'
const origin = z
  .string()
  .url()
  .parse(process.env.ORIGIN || 'http://localhost:' + port)
const uri = process.env.DRIVEDOC_URI || (!prod ? 'mongodb://127.0.0.1:27017/drivedoc_demo' : '')
const db = new URL(uri).pathname.slice(1)
if (
  !/^mongodb(\+srv)?:\/\//.test(uri) ||
  !/^drivedoc_(demo|test_[a-z0-9]+|live)$/.test(db) ||
  (demo && db === 'drivedoc_live') ||
  (prod && (db !== 'drivedoc_live' || !origin.startsWith('https://'))) ||
  new URL(origin).origin !== origin
)
  throw Error('Invalid deployment settings')
const dir = path.resolve(process.env.PRIVATE_DIR || '.data', db)
if (['dist', 'public', 'apps'].some((p) => dir.toLowerCase().startsWith(path.resolve(p).toLowerCase())))
  throw Error('Choose private storage outside the web root')
fs.mkdirSync(dir, { recursive: true })
function secret() {
  if (prod || process.env.SESSION_SECRET) return z.string().min(32).parse(process.env.SESSION_SECRET)
  const file = path.join(dir, 'session.key')
  if (!fs.existsSync(file))
    fs.writeFileSync(file, randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 })
  return fs.readFileSync(file, 'utf8')
}
export const config = {
  port,
  prod,
  demo,
  origin,
  uri,
  dir,
  db,
  secret: secret(),
  bind: process.env.BIND_HOST || '127.0.0.1',
}
