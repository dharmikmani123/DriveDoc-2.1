import { Pool, type PoolClient } from 'pg'
import { config } from './config'
import type { Actor, Incident } from '../../packages/contracts'
export const pool = new Pool(config.options)
pool.on('error', () => console.error('Database connection interrupted'))
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await fn(db)
    await db.query('COMMIT')
    return result
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    db.release()
  }
}
export async function connect() {
  const { rows } = await pool.query(
    'SELECT max(version) AS version, current_user AS username FROM drivedoc.schema_version',
  )
  if (rows[0].version !== 1 || (config.prod && rows[0].username !== 'drivedoc_runtime'))
    throw Error('Check schema version and role')
}
export const userByName = async (username: string, demo: boolean) =>
  (
    await pool.query<Actor & { hash: string }>(
      'SELECT username,role,demo,hash FROM drivedoc.users WHERE username=$1 AND demo=$2',
      [username, demo],
    )
  ).rows[0]
export async function incident(id: string, client?: PoolClient) {
  const result = await (client ?? pool).query<{ state: Incident }>(
    'SELECT state FROM drivedoc.incidents WHERE id=$1' + (client ? ' FOR UPDATE' : ''),
    [id],
  )
  return result.rows[0]?.state
}
