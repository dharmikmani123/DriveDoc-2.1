import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { Case, Message, User, FileRecord } from './models'
import {
  type Actor,
  type Incident,
  type Status,
  incidentLocation,
  approaches,
  eventInput,
  startInput,
  terminal,
  chatInput,
  id,
} from '../../packages/contracts'
export function ensure(value: unknown, status = 403, message = 'Access denied'): asserts value {
  if (!value) throw Object.assign(new Error(message), { status, public: true })
}
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export async function eligible(routing = true) {
  const users = await User.find({
    role: 'responder',
    available: true,
    demo: true,
    area: 'ECR',
    skills: 'Flat tyre',
    point: {
      $near: {
        $geometry: { type: 'Point', coordinates: incidentLocation.coordinates },
        $maxDistance: 10000,
      },
    },
  }).lean()
  return users
    .flatMap((u) => approaches.filter((a) => a.id === u.username))
    .map((a) => ({ ...a, minutes: routing ? a.minutes : undefined }))
    .sort((a, b) => (routing ? a.minutes! - b.minutes! : a.km - b.km))
}
export function fullAccess(c: Incident, u: Actor) {
  return (
    u.demo &&
    (u.role === 'driver'
      ? c.driver === u.username
      : u.role === 'operator'
        ? !c.owner || c.owner === u.username
        : c.assigned === u.username)
  )
}
export async function getCase(caseId: string, u: Actor) {
  const c = await Case.findById(id.parse(caseId)).lean()
  ensure(c, 404, 'Case missing')
  ensure(fullAccess(c, u))
  return c
}
export async function snapshot(c: Incident, u: Actor, options?: Incident['options']) {
  if (!fullAccess(c, u)) {
    ensure(u.demo && u.role === 'responder' && c.status === 'offered' && c.targets.includes(u.username))
    return {
      _id: c._id,
      issue: c.issue,
      status: c.status,
      version: c.version,
      updated: c.updated,
      created: c.created,
      deadline: c.deadline,
      history: [],
      targets: [u.username],
    }
  }
  const {
    _id,
    issue,
    summary,
    location,
    vehicle,
    captured,
    corrected,
    driver,
    owner,
    assigned,
    status,
    version,
    deadline,
    targets,
    history,
    updated,
    created,
  } = c
  return {
    _id,
    issue,
    summary,
    location,
    vehicle,
    captured,
    corrected,
    driver,
    owner,
    assigned,
    status,
    version,
    deadline,
    targets,
    history,
    updated,
    created,
    options:
      u.role === 'operator'
        ? (options ?? (await eligible(process.env.DEMO_ROUTING !== 'off')))
        : undefined,
  }
}
export async function change(caseId: string, u: Actor, input: unknown) {
  const { version, action, targets, reason } = eventInput.parse(input)
  const c = await Case.findById(id.parse(caseId)).lean()
  ensure(c && u.demo)
  const now = Date.now()
  const claim = action === 'accept' || action === 'decline'
  if (claim) ensure(u.role === 'responder')
  else ensure(fullAccess(c, u))
  ensure(c.version === version && !terminal.includes(c.status), 409, 'Case changed. Refresh the queue.')
  const patch: Partial<Incident> = { updated: now }
  const requireRole = (role: string, ...states: Status[]) => {
    ensure(u.role === role)
    ensure(states.includes(c.status), 409, 'Action unavailable')
  }
  const clear = () => Object.assign(patch, { targets: [], deadline: 0, assigned: '' })
  switch (action) {
    case 'correct':
      requireRole('driver', 'received', 'review', 'offered')
      clear()
      patch.status = c.status === 'received' ? 'received' : 'review'
      patch.corrected = true
      patch.captured = now
      patch.location = incidentLocation
      break
    case 'review':
      requireRole('operator', 'received')
      patch.owner = u.username
      patch.status = 'review'
      break
    case 'offer': {
      requireRole('operator', 'review')
      ensure(c.corrected && now - c.captured < 900000, 409, 'Ask driver to reconfirm location')
      const ready = await eligible()
      ensure(
        targets.length && targets.every((t) => ready.some((r) => r.id === t)),
        409,
        'Check responder availability',
      )
      patch.targets = [...new Set(targets)]
      patch.deadline = now + 300000
      patch.status = 'offered'
      break
    }
    case 'accept':
    case 'decline':
      requireRole('responder', 'offered')
      ensure(c.targets.includes(u.username) && c.deadline! > now, 409, 'Offer closed')
      if (action === 'accept') {
        ensure(
          (await eligible()).some((r) => r.id === u.username),
          409,
          'Responder unavailable',
        )
        clear()
        patch.assigned = u.username
        patch.status = 'accepted'
      } else {
        patch.targets = c.targets.filter((t) => t !== u.username)
        patch.status = patch.targets.length ? 'offered' : 'review'
        if (!patch.targets.length) patch.deadline = 0
      }
      break
    case 'expire':
      requireRole('operator', 'offered')
      ensure(now >= c.deadline!, 409, 'Offer still active')
      clear()
      patch.status = 'review'
      break
    case 'reassign':
      requireRole('operator', 'accepted', 'travel', 'offered')
      clear()
      patch.status = 'review'
      break
    case 'depart':
      requireRole('responder', 'accepted')
      patch.status = 'travel'
      break
    case 'arrive':
      requireRole('responder', 'travel')
      patch.status = 'arrived'
      break
    case 'resolve':
      requireRole('responder', 'arrived')
      patch.status = 'resolved'
      break
    case 'cancel':
      requireRole('driver', 'received', 'review', 'offered', 'accepted', 'travel')
      clear()
      patch.status = 'cancelled'
      break
    case 'unavailable':
      requireRole('operator', 'review', 'offered')
      clear()
      patch.status = 'unavailable'
      break
  }
  if (['resolve', 'cancel', 'unavailable', 'reassign', 'decline'].includes(action))
    ensure(reason, 400, 'Add a reason or outcome')
  const result = await Case.findOneAndUpdate(
    {
      _id: caseId,
      status: c.status,
      version,
      ...(claim ? { targets: u.username, deadline: { $gt: Date.now() } } : {}),
    },
    {
      $set: patch,
      $inc: { version: 1 },
      $push: {
        history: {
          $each: [{ at: now, actor: u.username, action, status: patch.status, reason }],
          $slice: -100,
        },
      },
    },
    { returnDocument: 'after' },
  ).lean()
  ensure(result, 409, 'Already updated. Refresh for the latest state.')
  return result
}
export async function postChat(caseId: string, u: Actor, data: unknown) {
  const { mid, text, attachment } = chatInput.parse(data)
  const c = await getCase(caseId, u)
  ensure(!terminal.includes(c.status), 409, 'Case closed')
  const file = attachment
    ? await FileRecord.findOne({ _id: attachment, driver: u.username, caseId, quarantine: false })
    : null
  if (attachment) ensure(file)
  for (let attempt = 0; attempt < 6; attempt++) {
    const old = await Message.findOne({ caseId, mid })
    if (old) {
      ensure(
        old.sender === u.username && old.text === text && old.attachment === attachment,
        409,
        'Duplicate message ID',
      )
      return old
    }
    const last = await Message.findOne({ caseId }).sort({ seq: -1 })
    try {
      return await Message.create({
        caseId,
        mid,
        sender: u.username,
        text,
        attachment,
        filename: file?.filename,
        seq: (last?.seq || 0) + 1,
        at: Date.now(),
      })
    } catch (e) {
      if ((e as { code: number }).code !== 11000) throw e
    }
  }
  throw Object.assign(Error(), { status: 409 })
}
export const replay = (caseId: string, cursor: number) =>
  Message.find({ caseId, seq: { $gt: cursor } })
    .sort({ seq: 1 })
    .limit(40)
    .lean()
export async function shared(token: string) {
  ensure(/^[a-f0-9]{48}$/.test(token), 404, 'Link unavailable')
  const c = await Case.findOne({ share: digest(token), until: { $gt: Date.now() } })
  ensure(c, 404, 'Expired or revoked link')
  return { status: c.status, updated: c.updated, until: c.until }
}
export function incidentRoutes(notify: (caseId: string) => void) {
  const api = Router()
  api.use((req, _res, next) => {
    ensure(req.session.actor?.demo)
    next()
  })
  api.get('/', async (req, res) => {
    const u = req.session.actor!
    const filter =
      u.role === 'driver'
        ? { driver: u.username }
        : u.role === 'operator'
          ? { $or: [{ owner: { $exists: false } }, { owner: u.username }] }
          : {
              $or: [
                { assigned: u.username },
                { targets: u.username, status: 'offered' as const, deadline: { $gt: Date.now() } },
              ],
            }
    const rows = await Case.find(filter).sort({ updated: -1 }).limit(100).lean()
    const options =
      u.role === 'operator' ? await eligible(process.env.DEMO_ROUTING !== 'off') : undefined
    res.json(await Promise.all(rows.map((c) => snapshot(c, u, options))))
  })
  api.post('/', async (req, res) => {
    const u = req.session.actor!
    ensure(u.role === 'driver')
    const key = id.parse(req.get('Idempotency-Key'))
    const data = startInput.parse(req.body)
    const payload = digest(JSON.stringify(data))
    const driver = u.username
    let c = await Case.findOne({ key, driver }).lean()
    if (!c) {
      const now = Date.now()
      ensure(
        now - data.captured < 900000 && data.captured <= now + 30000,
        409,
        'Refresh the sample location',
      )
      try {
        c = (
          await Case.create({
            _id: randomUUID(),
            key,
            driver,
            payload,
            issue: 'Flat tyre',
            vehicle: 'Silver hatchback',
            summary: data.summary,
            captured: data.captured,
            corrected: false,
            location: {
              ...incidentLocation,
              landmark: 'Water tower',
              direction: 'Carriageway unknown',
            },
            status: 'received',
            created: now,
            updated: now,
            version: 0,
            targets: [],
            history: [{ actor: driver, at: now, action: 'submit', status: 'received', reason: '' }],
          })
        ).toObject()
      } catch (e) {
        if ((e as { code: number }).code !== 11000) throw e
        c = await Case.findOne({ key, driver }).lean()
      }
    }
    ensure(c?.payload === payload, 409, 'Request key reused with different details')
    res.json(await snapshot(c, u))
  })
  api.get('/:id', async (req, res) =>
    res.json(await snapshot(await getCase(req.params.id, req.session.actor!), req.session.actor!)),
  )
  api.get('/:id/timeline', async (req, res) =>
    res.json(
      (await getCase(req.params.id, req.session.actor!)).history.slice(
        z.coerce
          .number()
          .int()
          .min(0)
          .parse(req.query.after || 0),
      ),
    ),
  )
  api.post('/:id/events', async (req, res) => {
    const c = await change(req.params.id, req.session.actor!, req.body)
    notify(c._id)
    res.json({ version: c.version })
  })
  api.get('/:id/chat', async (req, res) => {
    const c = await getCase(req.params.id, req.session.actor!)
    res.json(
      await replay(
        c._id,
        z.coerce
          .number()
          .nonnegative()
          .int()
          .parse(req.query.after || 0),
      ),
    )
  })
  api.post('/:id/chat', async (req, res) => {
    const msg = await postChat(req.params.id, req.session.actor!, req.body)
    notify(req.params.id)
    res.json(msg)
  })
  api.post('/:id/share', async (req, res) => {
    const c = await getCase(req.params.id, req.session.actor!)
    ensure(c.driver === req.session.actor!.username)
    const token = randomBytes(24).toString('hex')
    const revoke = z.boolean().parse(req.body.revoke)
    await Case.updateOne(
      { _id: c._id },
      { share: revoke ? '' : digest(token), until: revoke ? 0 : Date.now() + 600000 },
    )
    res.json({ token: revoke ? '' : token })
  })
  api.get('/:id/summary', async (req, res) => {
    const c = await getCase(req.params.id, req.session.actor!)
    ensure(c.driver === req.session.actor!.username)
    res
      .attachment('DriveDoc-case.json')
      .json({ simulation: true, ...(await snapshot(c, req.session.actor!)) })
  })
  return api
}
