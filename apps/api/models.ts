import mongoose, { Schema } from 'mongoose'
import { config } from './config'
import type { Actor, Incident, Chat } from '../../packages/contracts'
export const User = mongoose.model(
  'User',
  new Schema<
    Actor & {
      hash: string
      area: string
      available: boolean
      skills: string[]
      point: { type: string; coordinates: number[] }
    }
  >({
    username: { type: String, unique: true },
    hash: String,
    role: String,
    demo: Boolean,
    available: Boolean,
    area: String,
    skills: [String],
    point: { type: { type: String }, coordinates: { type: [Number], default: undefined } },
  }),
)
User.schema.index({ point: '2dsphere' })
type Stored = Incident & { key: string; payload: string; share?: string; until?: number }
const cases = new Schema<Stored>(
  {
    _id: String,
    driver: String,
    key: String,
    payload: String,
    issue: String,
    vehicle: String,
    summary: String,
    captured: Number,
    corrected: Boolean,
    status: String,
    version: Number,
    owner: String,
    assigned: String,
    targets: [String],
    deadline: Number,
    history: [Schema.Types.Mixed],
    created: Number,
    updated: Number,
    share: String,
    until: Number,
    location: Schema.Types.Mixed,
  },
  { versionKey: false },
)
cases.index({ driver: 1, key: 1 }, { unique: true })
cases.index({ status: 1, updated: -1 })
export const Case = mongoose.model('Incident', cases)
const chat = new Schema<Chat & { caseId: string }>({
  caseId: String,
  mid: String,
  sender: String,
  text: String,
  at: Number,
  seq: Number,
  attachment: String,
  filename: String,
})
chat.index({ caseId: 1, mid: 1 }, { unique: true })
chat.index({ caseId: 1, seq: 1 }, { unique: true })
export const Message = mongoose.model('CaseMessage', chat)
export const FileRecord = mongoose.model(
  'PrivateFile',
  new Schema({
    _id: String,
    driver: { type: String, required: true },
    caseId: String,
    filename: { type: String, required: true },
    expiry: String,
    done: Boolean,
    quarantine: Boolean,
  }),
)
export const Vehicle = mongoose.model(
  'Vehicle',
  new Schema({ driver: String, name: String, fuel: String }),
)
export async function connect() {
  await mongoose.connect(config.uri, { serverSelectionTimeoutMS: 5000 })
  await Promise.all(
    Object.values(mongoose.models).map(async (m) => {
      await m.init()
      await m.createIndexes()
    }),
  )
}
