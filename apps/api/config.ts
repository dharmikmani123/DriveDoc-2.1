import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { settings } from './settings'
export const config = settings(process.env)
if (!config.prod) {
  fs.mkdirSync(config.dir, { recursive: true })
  if (!config.secret) {
    const file = path.join(config.dir, 'session.key')
    if (!fs.existsSync(file))
      fs.writeFileSync(file, randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 })
    config.secret = fs.readFileSync(file, 'utf8')
  }
}
