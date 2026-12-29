import { storage } from './object-store'
import { config } from './config'
import { pool } from './models'

export const objects = storage(config)
export const verifyBucket = objects.verify
export async function removeQueued(id: string) {
  await objects.remove(id)
  await pool.query('DELETE FROM drivedoc.cleanup WHERE object_key=$1', [id])
}
let running = false
export async function cleanup() {
  if (running) return
  running = true
  try {
    const { rows } = await pool.query(
      'SELECT object_key FROM drivedoc.cleanup WHERE due<=now() ORDER BY due LIMIT 10',
    )
    for (const row of rows)
      await removeQueued(row.object_key).catch(() => console.error('Storage cleanup deferred'))
  } catch {
    console.error('Cleanup queue unavailable')
  } finally {
    running = false
  }
}
