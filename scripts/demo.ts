import mongoose from 'mongoose'
import { config } from '../apps/api/config'
import { connect, User } from '../apps/api/models'
import { names } from '../packages/contracts'
async function run() {
  if (!config.demo || !/^drivedoc_(demo|test_[a-z0-9]+)$/.test(config.db))
    throw Error('Demo database required')
  await connect()
  if (process.argv[2] === 'reset') {
    if (
      !/^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/drivedoc_(demo|test_[a-z0-9]+)$/.test(config.uri) ||
      process.env.CONFIRM_RESET !== config.db
    )
      throw Error('Set CONFIRM_RESET to the exact local demo database name')
    if (await User.exists({ demo: { $ne: true } }))
      throw Error('Registered accounts present. Use a fresh demo database.')
    await mongoose.connection.dropDatabase()
  }
  for (const [i, username] of names.entries())
    await User.updateOne(
      { username },
      {
        $setOnInsert: {
          username,
          demo: true,
          role: i === 0 ? 'driver' : i === 1 ? 'operator' : 'responder',
          area: 'ECR',
          available: true,
          skills: ['Flat tyre'],
          ...(i >= 2
            ? { point: { type: 'Point', coordinates: [80.21, i === 2 ? 12.5608 : 12.5806] } }
            : {}),
        },
      },
      { upsert: true },
    )
  console.log('Demo fixtures ready')
}
run().finally(() => mongoose.disconnect())
