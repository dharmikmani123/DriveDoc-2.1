import { z } from 'zod'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
const weather = z.object({
  timezone: z.string(),
  current: z.object({ time: z.iso.datetime({ local: true }), temperature_2m: z.number() }),
})
const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const routeBody = z.object({ coordinates: z.tuple([coordinate, coordinate]) }).strict()
const directions = z.object({
  features: z
    .array(
      z.object({
        properties: z.object({ summary: z.object({ distance: z.number().positive() }) }),
        geometry: z.object({
          type: z.literal('LineString'),
          coordinates: z.array(coordinate).min(2).max(100000),
        }),
      }),
    )
    .min(1),
})
const points = { Chennai: [80.27, 13.08], Puducherry: [79.81, 11.94] }
export async function forecast(city: keyof typeof points, request = fetch) {
  const [lon, lat] = points[city]
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    timezone: 'Asia/Kolkata',
    current: 'temperature_2m',
  }).toString()
  const response = await request(url, { signal: AbortSignal.timeout(4500) })
  if (!response.ok) throw Error()
  const result = weather.parse(await response.json())
  return {
    city,
    time: result.current.time,
    zone: result.timezone,
    temperature: result.current.temperature_2m,
  }
}
export async function route(
  key: string,
  request = fetch,
  coordinates = Object.values(points),
  signal?: AbortSignal,
) {
  const response = await request(
    'https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key },
      body: JSON.stringify({ coordinates }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(6000)]) : AbortSignal.timeout(6000),
    },
  )
  if (!response.ok) throw Error(response.status === 429 ? 'limited' : 'unavailable')
  const data = directions.parse(await response.json()).features[0]
  return {
    km: data.properties.summary.distance / 1000,
    geometry: data.geometry,
    line: data.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
  }
}
export const trips = Router()
const quota = rateLimit({
  windowMs: 60000,
  limit: 10,
  message: { error: 'Too many requests. Try again shortly.' },
})
trips.get('/providers', (_req, res) =>
  res.json({ forecast: process.env.ENABLE_WEATHER === 'true', route: !!process.env.ORS_API_KEY }),
)
trips.get('/forecast', quota, async (_req, res) => {
  try {
    if (process.env.ENABLE_WEATHER !== 'true') throw Error()
    res.json(await Promise.all([forecast('Chennai'), forecast('Puducherry')]))
  } catch {
    res.status(503).json({ error: 'Current weather unavailable. Sample conditions shown.' })
  }
})
trips.get('/route', quota, async (_req, res) => {
  try {
    if (!process.env.ORS_API_KEY) throw Error()
    const { km, line } = await route(process.env.ORS_API_KEY)
    res.json({ km, line })
  } catch {
    res.status(503).json({ error: 'Routing unavailable. Check your planned distance.' })
  }
})

trips.post('/route', quota, async (req, res) => {
  const { coordinates } = routeBody.parse(req.body)
  const key = process.env.ORS_API_KEY
  if (!key) {
    res.status(503).json({ error: 'Routing unavailable. Enter distance manually.' })
    return
  }
  const controller = new AbortController()
  res.on('close', () => controller.abort())
  try {
    const { km, geometry } = await route(key, fetch, coordinates, controller.signal)
    if (!res.destroyed) res.json({ km, geometry, received: Date.now() })
  } catch (error) {
    if (res.destroyed) return
    const limited = error instanceof Error && error.message === 'limited'
    res
      .status(limited ? 429 : 503)
      .json({
        error: limited
          ? 'Too many requests. Try again shortly.'
          : 'Routing unavailable. Enter distance manually.',
      })
  }
})
