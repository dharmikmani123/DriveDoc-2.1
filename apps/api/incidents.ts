import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { pool, transaction, incident } from './models'
import type { PoolClient } from 'pg'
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
export async function eligible(routing = true, db: PoolClient | typeof pool = pool) {
  const [lng, lat] = incidentLocation.coordinates
  const { rows: users } = await db.query<{ username: string }>(
    `
 SELECT username FROM drivedoc.users
 WHERE role='responder' AND available AND demo AND area='ECR' AND 'Flat tyre'=ANY(skills)
 AND lat IS NOT NULL AND lng IS NOT NULL
 AND power(sin(radians(lat-$1)/2),2)+cos(radians($1))*cos(radians(lat))*power(sin(radians(lng-$2)/2),2)
 <= power(sin(10.0/(2*6371)),2)`,
    [lat, lng],
  )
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
export async function getCase(caseId: string, u: Actor, db?: PoolClient) {
  const c = await incident(id.parse(caseId), db)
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
  return transaction(async (db) => {
    const { version, action, targets, reason } = eventInput.parse(input)
    const c = await incident(id.parse(caseId), db)
    ensure(c && u.demo)
    const now = Date.now()
    const claim = action === 'accept' || action === 'decline'
    if (claim) ensure(u.role === 'responder')
    else ensure(fullAccess(c, u))
    ensure(
      c.version === version && !terminal.includes(c.status),
      409,
      'Case changed. Refresh the queue.',
    )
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
        const ready = await eligible(true, db)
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
            (await eligible(true, db)).some((r) => r.id === u.username),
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
    const next = {
      ...c,
      ...patch,
      version: version + 1,
      history: [
        ...c.history,
        { at: now, actor: u.username, action, status: patch.status!, reason },
      ].slice(-100),
    }
    const result = await db.query('UPDATE drivedoc.incidents SET state=$1 WHERE id=$2 AND version=$3', [
      next,
      caseId,
      version,
    ])
    ensure(result.rowCount, 409, 'Already updated. Refresh for the latest state.')
    return next
  })
}
const messageFields = 'mid,sender,text,at::float8 AS at,seq,attachment,filename'
export async function postChat(caseId: string, u: Actor, data: unknown) {
  const { mid, text, attachment } = chatInput.parse(data)
  return transaction(async (db) => {
    const c = await getCase(caseId, u, db)
    ensure(!terminal.includes(c.status), 409, 'Case closed')
    const old = (
      await db.query(
        'SELECT ' + messageFields + ' FROM drivedoc.messages WHERE case_id=$1 AND mid=$2',
        [caseId, mid],
      )
    ).rows[0]
    if (old) {
      ensure(
        old.sender === u.username && old.text === text && (old.attachment ?? undefined) === attachment,
        409,
        'Duplicate message ID',
      )
      return old
    }
    const file = attachment
      ? (
          await db.query(
            'SELECT filename FROM drivedoc.files WHERE _id=$1 AND driver=$2 AND case_id=$3 AND NOT quarantine FOR SHARE',
            [attachment, u.username, caseId],
          )
        ).rows[0]
      : null
    if (attachment) ensure(file)
    // The incident lock serializes sequence allocation and case closure.
    return (
      await db.query(
        `INSERT INTO drivedoc.messages(case_id,mid,sender,text,at,attachment,filename,seq)
 SELECT $1,$2,$3,$4,$5,$6,$7,coalesce(max(seq),0)+1 FROM drivedoc.messages WHERE case_id=$1 RETURNING ` +
          messageFields,
        [caseId, mid, u.username, text, Date.now(), attachment, file?.filename],
      )
    ).rows[0]
  })
}
export async function replay(caseId: string, cursor: number) {
  return (
    await pool.query(
      'SELECT ' +
        messageFields +
        ' FROM drivedoc.messages WHERE case_id=$1 AND seq>$2 ORDER BY seq LIMIT 40',
      [caseId, cursor],
    )
  ).rows
}
export async function shared(token: string) {
  ensure(/^[a-f0-9]{48}$/.test(token), 404, 'Link unavailable')
  const c = (
    await pool.query(
      'SELECT status,updated::float8 AS updated,share_until::float8 AS until FROM drivedoc.incidents WHERE share=$1 AND share_until>$2',
      [digest(token), Date.now()],
    )
  ).rows[0]
  ensure(c, 404, 'Expired or revoked link')
  return c
}
export function incidentRoutes(notify: (caseId: string) => void) {
  const api = Router()
  api.use((req, _res, next) => {
    ensure(req.session.actor?.demo)
    next()
  })
  api.get('/', async (req, res) => {
    const u = req.session.actor!
    const { rows } = await pool.query<{ state: Incident }>(
      `SELECT state FROM drivedoc.incidents WHERE
 ($1='driver' AND driver=$2) OR
 ($1='operator' AND (state->>'owner' IS NULL OR state->>'owner'=$2)) OR
 ($1='responder' AND (state->>'assigned'=$2 OR
 (status='offered' AND (state->'targets') ? $2 AND (state->>'deadline')::bigint>$3)))
 ORDER BY updated DESC LIMIT 100`,
      [u.role, u.username, Date.now()],
    )
    const options =
      u.role === 'operator' ? await eligible(process.env.DEMO_ROUTING !== 'off') : undefined
    res.json(await Promise.all(rows.map(({ state }) => snapshot(state, u, options))))
  })
  api.post('/', async (req, res) => {
    const u = req.session.actor!
    ensure(u.role === 'driver')
    const key = id.parse(req.get('Idempotency-Key'))
    const data = startInput.parse(req.body)
    const payload = digest(JSON.stringify(data))
    const driver = u.username
    const c = await transaction(async (db) => {
      const lookup = async () =>
        (
          await db.query<{ payload: string; state: Incident }>(
            'SELECT payload,state FROM drivedoc.incidents WHERE driver=$1 AND request_key=$2',
            [driver, key],
          )
        ).rows[0]
      const existing = await lookup()
      if (existing) return existing
      const now = Date.now()
      ensure(
        now - data.captured < 900000 && data.captured <= now + 30000,
        409,
        'Refresh the sample location',
      )
      const state: Incident = {
        _id: randomUUID(),
        driver,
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
      }
      await db.query(
        'INSERT INTO drivedoc.incidents(id,driver,request_key,payload,state) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(driver,request_key) DO NOTHING',
        [state._id, driver, key, payload, state],
      )
      return lookup()
    })
    ensure(c?.payload === payload, 409, 'Request key reused with different details')
    res.json(await snapshot(c.state, u))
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
    await pool.query(
      'UPDATE drivedoc.incidents SET share=$1,share_until=$2 WHERE id=$3 AND driver=$4',
      [revoke ? null : digest(token), revoke ? null : Date.now() + 600000, c._id, c.driver],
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
