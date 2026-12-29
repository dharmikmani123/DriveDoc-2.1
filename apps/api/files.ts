import { rateLimit } from 'express-rate-limit'
import { observe, type Evidence } from './gemini'
import { Router } from 'express'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { objects, removeQueued } from './storage'
import path from 'node:path'
import { z } from 'zod'
import sharp from 'sharp'
import { config } from './config'
import { pool, transaction } from './models'
import { ensure, getCase } from './incidents'
import { vehicleInput, id, isRisk } from '../../packages/contracts'
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 5, fieldSize: 2000 },
})
async function inspect(f: Express.Multer.File | undefined, imageOnly = false) {
  ensure(f, 400, 'Select a file')
  const { fileTypeFromBuffer } = await import('file-type')
  const type = await fileTypeFromBuffer(f.buffer).catch(() => undefined)
  const ext = path.extname(f.originalname).toLowerCase().replace('.jpeg', '.jpg')
  ensure(
    type &&
      type.mime === f.mimetype &&
      '.' + type.ext === ext &&
      (imageOnly ? ['jpg', 'png'] : ['pdf', 'jpg', 'png']).includes(type.ext),
    400,
    'Use a matching PDF, JPEG or PNG',
  )
  return f
}
export const files = Router()
const fields = `_id,driver,filename,case_id AS "caseId",to_char(expiry,'YYYY-MM-DD') AS expiry,done,quarantine`
files.get('/garage', async (req, res) => {
  const { role, username: driver } = req.session.actor!
  ensure(role === 'driver')
  const vehicles = await pool.query('SELECT * FROM drivedoc.vehicles WHERE driver=$1', [driver])
  const documents = await pool.query(
    'SELECT ' + fields + ' FROM drivedoc.files WHERE driver=$1 AND case_id IS NULL',
    [driver],
  )
  res.json({ vehicles: vehicles.rows, documents: documents.rows })
})
files.post('/vehicles', async (req, res) => {
  const actor = req.session.actor!
  ensure(actor.role === 'driver')
  const { name, fuel } = vehicleInput.parse(req.body)
  res.json(
    (
      await pool.query(
        'INSERT INTO drivedoc.vehicles(_id,driver,name,fuel) VALUES ($1,$2,$3,$4) RETURNING *',
        [randomUUID(), actor.username, name, fuel],
      )
    ).rows[0],
  )
})
files.post('/files', upload.single('file'), async (req, res) => {
  const actor = req.session.actor!
  const f = await inspect(req.file)
  const caseId = id.optional().parse(req.body.caseId)
  if (caseId) await getCase(caseId, actor)
  else ensure(actor.role === 'driver')
  const expiry = caseId ? undefined : z.iso.date().parse(req.body.expiry)
  const key = randomUUID(),
    fileId = randomUUID()
  const filename = path
    .basename(f.originalname)
    .replace(/[^a-z0-9_. -]/gi, '_')
    .slice(-96)
  await pool.query("INSERT INTO drivedoc.cleanup(object_key,due) VALUES($1,now()+interval '1 hour')", [
    key,
  ])
  try {
    await objects.put(key, f.buffer, f.mimetype)
    const record = await transaction(async (db) => {
      if (caseId) await getCase(caseId, actor, db)
      ensure(
        (await db.query('DELETE FROM drivedoc.cleanup WHERE object_key=$1 AND due>now()', [key]))
          .rowCount,
        503,
      )
      return (
        await db.query(
          'INSERT INTO drivedoc.files(_id,driver,filename,case_id,expiry,quarantine,object_key,mime) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ' +
            fields,
          [fileId, actor.username, filename, caseId, expiry, config.prod, key, f.mimetype],
        )
      ).rows[0]
    })
    res.json(record)
  } catch (e) {
    // Check for an outstanding intent even if the commit acknowledgement was lost.
    if ((await pool.query('SELECT 1 FROM drivedoc.cleanup WHERE object_key=$1', [key])).rowCount)
      await removeQueued(key).catch(() => {})
    throw e
  }
})
files.get('/files/:id', async (req, res) => {
  const actor = req.session.actor!
  const f = (await pool.query('SELECT * FROM drivedoc.files WHERE _id=$1', [id.parse(req.params.id)]))
    .rows[0]
  ensure(f && !f.quarantine)
  if (f.case_id) await getCase(f.case_id, actor)
  else ensure(f.driver === actor.username)
  const bytes = await objects.get(f.object_key)
  res.attachment(f.filename).type(f.mime).send(bytes)
})
files.patch('/files/:id', async (req, res) => {
  const done = z.boolean().parse(req.body.done)
  ensure(
    (
      await pool.query(
        'UPDATE drivedoc.files SET done=$1 WHERE _id=$2 AND driver=$3 AND case_id IS NULL',
        [done, id.parse(req.params.id), req.session.actor!.username],
      )
    ).rowCount,
  )
  res.json({ ok: true })
})
files.delete('/files/:id', async (req, res) => {
  const actor = req.session.actor!
  const key = await transaction(async (db) => {
    const fileId = id.parse(req.params.id)
    const f = (
      await db.query('SELECT * FROM drivedoc.files WHERE _id=$1 AND driver=$2', [
        fileId,
        actor.username,
      ])
    ).rows[0]
    ensure(f)
    if (f.case_id) await getCase(f.case_id, actor, db)
    ensure(
      (
        await db.query('DELETE FROM drivedoc.files WHERE _id=$1 AND driver=$2', [
          fileId,
          actor.username,
        ])
      ).rowCount,
    )
    await db.query('INSERT INTO drivedoc.cleanup(object_key) VALUES ($1)', [f.object_key])
    return f.object_key
  })
  await removeQueued(key).catch(() => console.error('Storage cleanup deferred'))
  res.json({ ok: true })
})
files.post(
  '/spanner',
  rateLimit({
    windowMs: 60000,
    limit: 8,
    message: { error: 'Too many requests. Try again shortly.' },
  }),
  upload.single('image'),
  async (req, res) => {
    const text = z.string().trim().min(1).max(500).parse(req.body.text)
    if (isRisk(text)) return res.json({ risk: true })

    ensure(
      !config.prod && process.env.ENABLE_AI === 'true' && process.env.GEMINI_API_KEY,
      503,
      'Gemini is not configured.',
    )
    // A legacy consent covered keywords only. Never repurpose it for free text.
    ensure(
      req.body.agree === 'yes' && req.body.consent === 'description-and-image',
      400,
      'Consent required',
    )
    const language = z.enum(['en', 'ta', 'te']).parse(req.body.language)
    const parts: Evidence[] = [{ text }]
    if (req.file) {
      const image = await inspect(req.file, true)
      const bytes = await sharp(image.buffer, { limitInputPixels: 16000000 })
        .rotate()
        .resize({ width: 800, withoutEnlargement: true })
        .jpeg()
        .toBuffer()
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: bytes.toString('base64') } })
    }
    try {
      const { GoogleGenAI } = await import('@google/genai')
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
      res.json(await observe(parts, language, (params) => ai.models.generateContent(params)))
    } catch {
      res.status(503).json({ error: 'Gemini could not respond. Please retry.' })
    }
  },
)
