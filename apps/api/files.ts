import { Router } from 'express'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import sharp from 'sharp'
import { config } from './config'
import { FileRecord, Vehicle } from './models'
import { ensure, getCase } from './incidents'
import { vehicleInput, id, isRisk, analysisSchema } from '../../packages/contracts'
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
files.get('/garage', async (req, res) => {
  const { role, username: driver } = req.session.actor!
  ensure(role === 'driver')
  res.json({
    vehicles: await Vehicle.find({ driver }),
    documents: await FileRecord.find({ driver, caseId: { $exists: false } }),
  })
})
files.post('/vehicles', async (req, res) => {
  ensure(req.session.actor!.role === 'driver')
  res.json(
    await Vehicle.create({ ...vehicleInput.parse(req.body), driver: req.session.actor!.username }),
  )
})
files.post('/files', upload.single('file'), async (req, res) => {
  const actor = req.session.actor!
  const f = await inspect(req.file)
  const caseId = id.optional().parse(req.body.caseId)
  if (caseId) await getCase(caseId, actor)
  else ensure(actor.role === 'driver')
  const expiry = caseId ? undefined : z.iso.date().parse(req.body.expiry)
  const _id = randomUUID()
  const target = path.join(config.dir, _id)
  const filename = path
    .basename(f.originalname)
    .replace(/[^a-z0-9_. -]/gi, '_')
    .slice(-96)
  try {
    await fs.writeFile(target, f.buffer, { flag: 'wx', mode: 0o600 })
    res.json(
      await FileRecord.create({
        _id,
        driver: actor.username,
        filename,
        caseId,
        expiry,
        done: false,
        quarantine: config.prod,
      }),
    )
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') await fs.rm(target, { force: true })
    throw e
  }
})
files.get('/files/:id', async (req, res) => {
  const actor = req.session.actor!
  const f = await FileRecord.findById(id.parse(req.params.id))
  ensure(f && !f.quarantine)
  if (f.caseId) await getCase(f.caseId, actor)
  else ensure(f.driver === actor.username)
  res.download(f._id!, f.filename, { root: config.dir, cacheControl: false })
})
files.patch('/files/:id', async (req, res) => {
  const file = await FileRecord.findOneAndUpdate(
    { _id: id.parse(req.params.id), driver: req.session.actor!.username, caseId: { $exists: false } },
    { done: z.boolean().parse(req.body.done) },
  )
  ensure(file)
  res.json({ ok: true })
})
files.delete('/files/:id', async (req, res) => {
  const f = await FileRecord.findOne({
    _id: id.parse(req.params.id),
    driver: req.session.actor!.username,
  })
  ensure(f)
  if (f.caseId) await getCase(f.caseId, req.session.actor!)
  await fs.rm(path.join(config.dir, f._id!), { force: true })
  await f.deleteOne()
  res.json({ ok: true })
})
files.post('/spanner', upload.single('image'), async (req, res) => {
  const text = z.string().trim().min(1).max(500).parse(req.body.text)
  if (isRisk(text)) return res.json({ risk: true })
  ensure(req.body.consent === 'yes', 400, 'Consent required')
  ensure(
    process.env.ENABLE_AI === 'true' && process.env.GEMINI_API_KEY,
    503,
    'AI unavailable. Use the issue picker.',
  )
  // Forward symptom categories only. Free-form text stays out of the provider prompt.
  const symptoms = text
    .toLowerCase()
    .match(
      /\b(flat|tyre|tire|engine|battery|rattle|stall|clicking|starter|light|noise|wobble|puncture|vibration|overheat|wheel|start|oil)\b/g,
    )
  const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [
    { text: symptoms?.join(' ') || 'Unclear vehicle issue' },
  ]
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
    const result = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      contents: [{ role: 'user', parts }],
      config: {
        httpOptions: { timeout: 12000 },
        systemInstruction:
          'Return JSON string fields observation, uncertainty, question and summary. Only describe observations and one follow-up question. Flag any danger. No repair advice or driving clearance.',
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    })
    const parsed = analysisSchema.parse(JSON.parse(result.text || ''))
    res.json(isRisk(JSON.stringify(parsed)) ? { risk: true } : parsed)
  } catch {
    res.status(503).json({ error: 'AI unavailable. Use the issue picker.' })
  }
})
