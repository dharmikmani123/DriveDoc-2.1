import 'dotenv/config'
import { Client } from 'pg'
import { readFileSync } from 'node:fs'
import { target } from '../apps/api/settings'
async function main() {
  const env = process.env
  if (
    env.NODE_ENV === 'production' &&
    (!env.MIGRATION_DATABASE_URL || env.CONFIRM_PROJECT !== env.SUPABASE_PROJECT_REF)
  )
    throw Error('Separate migration credentials and project confirmation required')
  const db = new Client(
    target(env, env.NODE_ENV === 'production' || !!env.MIGRATION_DATABASE_URL).options,
  )
  await db.connect()
  try {
    await db.query('BEGIN')
    await db.query("SELECT pg_advisory_xact_lock(hashtext('drivedoc.schema'))")
    const exists = (await db.query("SELECT to_regclass('drivedoc.schema_version') AS table_name"))
      .rows[0].table_name
    if (!exists)
      await db.query(
        readFileSync('migrations/001_initial.sql', 'utf8')
          .replace(/^BEGIN;$/m, '')
          .replace(/^COMMIT;$/m, ''),
      )
    const version = (await db.query('SELECT max(version) AS version FROM drivedoc.schema_version'))
      .rows[0].version
    if (version !== 1) throw Error('Unexpected schema version')
    await db.query('COMMIT')
    console.log('DriveDoc schema v1 ready')
  } catch (e) {
    await db.query('ROLLBACK')
    throw e
  } finally {
    await db.end()
  }
}
main().catch(() => {
  console.error('Migration failed. Verify the database, target and permissions.')
  process.exitCode = 1
})
