import { z } from 'zod'
export const roles = ['driver', 'operator', 'responder'] as const
export type Role = (typeof roles)[number]
export const names = ['driver', 'desk', 'ravi', 'nila'] as const
export const actions = [
  'correct',
  'review',
  'offer',
  'accept',
  'decline',
  'depart',
  'arrive',
  'resolve',
  'cancel',
  'unavailable',
  'reassign',
  'expire',
] as const
export const labels = {
  received: 'Received · awaiting review',
  review: 'Under review',
  offered: 'Awaiting responder',
  accepted: 'Accepted',
  travel: 'On the way',
  arrived: 'Arrived',
  resolved: 'Resolved',
  cancelled: 'Cancelled',
  unavailable: 'No responder available',
}
export type Status = keyof typeof labels
export const terminal: Status[] = ['resolved', 'cancelled', 'unavailable']
export const id = z.string().uuid()
export const eventInput = z
  .object({
    version: z.number().int().nonnegative(),
    action: z.enum(actions),
    reason: z.string().trim().max(200).default(''),
    targets: z
      .array(z.enum(['ravi', 'nila']))
      .max(2)
      .default([]),
  })
  .strict()
export const startInput = z
  .object({
    consent: z.literal(true),
    captured: z.number().int(),
    summary: z.string().trim().max(180).default(''),
  })
  .strict()
export const chatInput = z
  .object({ mid: id, text: z.string().trim().min(1).max(800), attachment: id.optional() })
  .strict()
export const watchInput = z
  .object({ caseId: id, cursor: z.number().int().nonnegative().default(0) })
  .strict()
export const authInput = z
  .object({
    username: z.string().regex(/^[a-z0-9_-]{4,32}$/),
    password: z
      .string()
      .min(12)
      .max(64)
      .refine((s) => new TextEncoder().encode(s).length <= 72),
  })
  .strict()
export const vehicleInput = z
  .object({
    name: z.string().trim().min(2).max(60),
    fuel: z.enum(['Petrol', 'Diesel', 'Electric']),
  })
  .strict()
export const analysisSchema = z.object({
  observation: z.string().trim().min(1).max(500),
  uncertainty: z.string().trim().min(1).max(300),
  question: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(180),
})
export const spannerUrgencies = ['inspection', 'roadside', 'emergency'] as const
export type SpannerResult =
  { risk: true } | (z.infer<typeof analysisSchema> & { urgency: 'inspection' | 'roadside' })

export function isRisk(text: string) {
  // Exclude only local tyre-air phrases. A second hazard in the same report still wins.
  const report = text
    .replace(
      /\b(?:tyre|tire)\s+(?:is\s+)?(?:air\s+)?leak(?:s|ing|age)?\b(?!\s+(?:fuel|petrol|diesel|oil|gas|fluid))/gi,
      ' ',
    )
    .replace(/\b(?:air\s+leak(?:s|ing|age)?|leak(?:s|ing)?\s+air)\b/gi, ' ')
    .replace(/(?:டயரில்?\s*)?காற்று\s*கசிவு|గాలి\s*లీక్/gu, ' ')
    .replace(/\b(?:no|without)\s+(?:injur(?:y|ies)|smoke|fire)\b/gi, ' ')
  return /\b(?:smok(?:e|ing|y)|fires?|flames?|injur\w*|hurt|brak\w*|leak\w*|high[ -]?voltage|sparks?|sparking|burn\w*|bleed\w*|shock|crash\w*|(?:stuck|stranded|stopped) (?:in|on) (?:a |the )?(?:live |active |traffic )lane)\b|புகை|தீ|காயம்|பிரேக்|கசிவு|விபத்து|மின்சாரம்|పొగ|మంట|గాయం|బ్రేక్|లీక్|ప్రమాదం|షాక్/i.test(
    report,
  )
}
export const incidentLocation = {
  road: 'East Coast Road · KM 56',
  landmark: 'Blue water tower',
  direction: 'Toward Puducherry · southbound service road',
  coordinates: [80.21, 12.55],
  accuracy: 35,
}
export const approaches = [
  { id: 'ravi', name: 'Ravi', km: 1.2, minutes: 19, via: 'Opposite side · median detour' },
  { id: 'nila', name: 'Nila', km: 3.4, minutes: 9, via: 'Southbound · direct access' },
] as const
export type Actor = { username: string; role: Role; demo: boolean }
export type Incident = {
  _id: string
  driver: string
  issue: string
  vehicle: string
  summary: string
  captured: number
  corrected: boolean
  version: number
  status: Status
  owner?: string
  assigned?: string
  targets: string[]
  deadline?: number
  created: number
  updated: number
  history: { at: number; actor: string; status: Status; action: string; reason: string }[]
  location?: typeof incidentLocation
  options?: { id: string; name: string; km: number; minutes?: number; via: string }[]
}
export type Chat = {
  mid: string
  sender: string
  text: string
  at: number
  seq: number
  attachment?: string
  filename?: string
}
export function litres(distance: number, mileage: number, price: number) {
  if (![distance, mileage, price].every((n) => Number.isFinite(n) && n > 0))
    throw Error('Enter positive values')
  return { volume: distance / mileage, cost: (distance * price) / mileage }
}
export function expiry(iso: string, now = new Date()) {
  const today = new Date(now.getTime() + 19800000).toISOString().slice(0, 10)
  const days = (Date.parse(iso) - Date.parse(today)) / 86400000
  return days < 0
    ? 'Expired'
    : days === 0
      ? 'Due today'
      : days <= 7
        ? 'Due within 7 days'
        : days <= 30
          ? 'Due within 30 days'
          : 'Current'
}
