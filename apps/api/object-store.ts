import fs from 'node:fs/promises'
import path from 'node:path'
import type { settings as readSettings } from './settings'
export function storage(
  settings: Pick<ReturnType<typeof readSettings>, 'prod' | 'url' | 'key' | 'bucket' | 'dir'>,
  request = fetch,
) {
  const { prod, url, key, bucket, dir } = settings
  const headers: Record<string, string> = { apikey: key }
  async function send(endpoint: string, method = 'GET', body?: BodyInit, mime?: string) {
    const res = await request(url + '/storage/v1/' + endpoint, {
      headers: { ...headers, ...(mime ? { 'Content-Type': mime } : {}) },
      method,
      body,
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    })
    if (!res.ok) throw Error('Private storage unavailable')
    return res
  }
  return {
    async verify() {
      if (!prod) return
      const b = await (await send('bucket/' + bucket)).json()
      if (b.id !== bucket || b.public !== false) throw Error('Expected a private bucket')
    },
    async put(id: string, bytes: Buffer, mime: string) {
      if (prod) await send('object/' + bucket + '/' + id, 'POST', new Uint8Array(bytes), mime)
      else await fs.writeFile(path.join(dir, id), bytes, { flag: 'wx', mode: 0o600 })
    },
    async get(id: string) {
      if (!prod) return fs.readFile(path.join(dir, id))
      const response = await send('object/authenticated/' + bucket + '/' + id)
      return Buffer.from(await response.arrayBuffer())
    },
    async remove(id: string) {
      if (prod)
        await send('object/' + bucket, 'DELETE', JSON.stringify({ prefixes: [id] }), 'application/json')
      else await fs.rm(path.join(dir, id), { force: true })
    },
  }
}
