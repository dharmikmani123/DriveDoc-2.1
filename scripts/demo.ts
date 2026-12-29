import { config } from '../apps/api/config'
import { pool, transaction } from '../apps/api/models'
import { names } from '../packages/contracts'
async function run() {
  if (config.prod || !config.demo || !/^drivedoc_(demo|test_[a-f0-9]{16})$/.test(config.db))
    throw Error('Local demo only')
  await transaction(async (db) => {
    if (process.argv[2] === 'reset') {
      if (
        process.env.CONFIRM_RESET !== config.db ||
        !['127.0.0.1', 'localhost'].includes(new URL(config.uri).hostname)
      )
        throw Error('Explicit local confirmation required')
      if ((await db.query('SELECT 1 FROM drivedoc.users WHERE NOT demo LIMIT 1')).rowCount)
        throw Error('Personal accounts present')
      await db.query(
        'TRUNCATE drivedoc.sessions,drivedoc.files,drivedoc.vehicles,drivedoc.messages,drivedoc.incidents,drivedoc.users',
      )
    }
    for (const [i, name] of names.entries())
      await db.query(
        `INSERT INTO drivedoc.users(username,role,demo,area,available,skills,lat,lng)
 VALUES($1,$2,true,'ECR',true,ARRAY['Flat tyre'],$3,$4) ON CONFLICT(username) DO NOTHING`,
        [
          name,
          i === 0 ? 'driver' : i === 1 ? 'operator' : 'responder',
          i < 2 ? null : i === 2 ? 12.5608 : 12.5806,
          i < 2 ? null : 80.21,
        ],
      )
  })
  console.log('Demo fixtures ready')
}
run()
  .catch(() => {
    console.error('Seed rejected. Check migration, local target and demo settings.')
    process.exitCode = 1
  })
  .finally(() => pool.end())
