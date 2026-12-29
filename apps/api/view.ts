import { connect, Message, Case } from './models'
import mongoose from 'mongoose'
import { terminal } from '../../packages/contracts'
connect()
  .then(async () => {
    console.log({
      openConversations: await Case.countDocuments({ status: { $nin: terminal } }),
      messages: await Message.countDocuments(),
    })
    if (process.argv.includes('--senders')) console.log(await Message.distinct('sender'))
  })
  .finally(() => mongoose.disconnect())
