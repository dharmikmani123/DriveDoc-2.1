import { z } from 'zod'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { randomUUID } from 'node:crypto'
import { corridor, rankStops, type XY } from './corridor'

const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const pair = z.object({ coordinates: z.tuple([coordinate, coordinate]) }).strict()
const line = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(coordinate).min(2).max(100000),
})
const agent = 'DriveDoc/2.2 (+https://github.com/dharmikmani123/DriveDoc-2.1)'
// External lookups are opt-in locally. The public zero-budget preview has no provider keys.
const local = process.env.NODE_ENV === 'development' || !process.env.NODE_ENV
const osrm = local ? process.env.OSRM_URL || '' : ''
const photon = local ? process.env.PHOTON_URL || '' : ''
const overpass = local ? process.env.OVERPASS_URL || '' : ''
const alternate = ''
const ors = local ? process.env.ORS_API_KEY : undefined
const meteo = local && process.env.ENABLE_WEATHER === 'true'
const limited = 'Too many requests. Try again shortly.'
const check = (r: Response) => {
  if (!r.ok) throw Error(r.status === 429 ? 'limited' : 'provider')
}
const headers = { 'User-Agent': agent, Accept: 'application/json' }
const signalFor = (ms: number, s?: AbortSignal) =>
  s ? AbortSignal.any([s, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms)

export async function forecast([lon, lat]: XY, request = fetch) {
  const url = new URL(process.env.WEATHER_URL || 'https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    current: 'temperature_2m',
    timezone: 'auto',
  }).toString()
  if (process.env.WEATHER_API_KEY) url.searchParams.set('apikey', process.env.WEATHER_API_KEY)
  const response = await request(url, { headers, signal: signalFor(12500) })
  check(response)
  const data = z
    .object({
      current: z.object({ temperature_2m: z.number(), time: z.string() }),
      timezone: z.string(),
    })
    .parse(await response.json())
  return { temperature: data.current.temperature_2m, time: data.current.time, zone: data.timezone }
}

export async function places(query: string, request = fetch, base = photon) {
  const url = new URL(base)
  url.search = new URLSearchParams({ q: query, limit: '8', lang: 'en' }).toString()
  const r = await request(url, { headers, signal: signalFor(11000) })
  check(r)
  const rows = z
    .object({
      features: z.array(
        z.object({
          geometry: z.object({ coordinates: coordinate }),
          properties: z.object({
            name: z.string().optional(),
            state: z.string().optional(),
            country: z.string().optional(),
            countrycode: z.string().optional(),
            osm_value: z.string().optional(),
          }),
        }),
      ),
    })
    .parse(await r.json())
  const seen = new Set<string>()
  return rows.features
    .map(({ geometry, properties: p }) => ({
      label: [...new Set([p.name, p.state, p.country].filter(Boolean))].join(', '),
      coordinates: geometry.coordinates,
      score:
        Number(p.countrycode?.toLowerCase() === 'in') * 2 +
        Number(['city', 'town', 'village', 'municipality'].includes(p.osm_value || '')),
    }))
    .sort((a, b) => b.score - a.score)
    .filter((p) => {
      if (!p.label || seen.has(p.label)) return false
      seen.add(p.label)
      return true
    })
    .slice(0, 5)
}

let nextRoute = 0
export async function route(
  key: string,
  request: typeof fetch,
  coordinates: XY[],
  signal?: AbortSignal,
  base = osrm,
) {
  let geometry, metres
  if (key) {
    const r = await request(
      'https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson',
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', Authorization: key },
        body: JSON.stringify({ coordinates }),
        signal: signalFor(10500, signal),
      },
    )
    check(r)
    const feature = (await r.json()).features[0]
    geometry = line.parse(feature.geometry)
    metres = feature.properties.summary.distance
  } else {
    if (!base) throw Error('disabled')
    if (request === fetch && Date.now() < nextRoute) throw Error('limited')
    if (request === fetch) nextRoute = Date.now() + 1050
    const points = coordinates.map((p) => p.map((n) => n.toFixed(6)).join(',')).join(';')
    const r = await request(
      base.replace(/\/$/, '') +
        '/route/v1/driving/' +
        points +
        '?overview=full&geometries=geojson&steps=false',
      { headers, signal: signalFor(10500, signal) },
    )
    check(r)
    const path = (await r.json()).routes[0]
    geometry = line.parse(path.geometry)
    metres = path.distance
  }
  return { km: z.number().positive().parse(metres) / 1000, geometry }
}

// Keep only the simplified corridor, in memory and tied to the requesting session.
type Trip = { path: XY[]; owner: string; expires: number; km: number }
const recent = new Map<string, Trip>()
function prune() {
  for (const [key, r] of recent) if (r.expires < Date.now()) recent.delete(key)
}
setInterval(prune, 60000).unref()
export async function stations(
  path: XY[],
  km: number,
  request = fetch,
  base = overpass,
  backup = base === overpass ? alternate : '',
) {
  try {
    return await queryStations(path, km, request, base, backup ? 11500 : 17000)
  } catch (e) {
    // Respect throttling. Never send a configured host's requests to a public mirror.
    if (!backup || (e instanceof Error && e.message === 'limited')) throw e
    return queryStations(path, km, request, backup, 11500)
  }
}

async function queryStations(
  path: XY[],
  km: number,
  request: typeof fetch,
  base: string,
  timeout: number,
) {
  const url = new URL(base)
  // Compact trips can use Overpass's spatial index instead of a costly polyline scan.
  // Always filter returned candidates against the actual corridor on this server.
  const ys = path.map((p) => p[1]),
    xs = path.map((p) => p[0])
  const south = Math.floor((Math.min(...ys) - 0.016) * 100) / 100
  const north = Math.ceil((Math.max(...ys) + 0.016) * 100) / 100
  const pad =
    0.016 / Math.max(0.01, Math.cos((Math.max(Math.abs(south), Math.abs(north)) * Math.PI) / 180))
  const west = Math.floor((Math.min(...xs) - pad) * 100) / 100
  const east = Math.ceil((Math.max(...xs) + pad) * 100) / 100
  const compact =
    path.length > 1 &&
    west >= -180 &&
    east <= 180 &&
    south >= -85 &&
    north <= 85 &&
    (north - south) * (east - west) <= 0.15
  const coords = path.map(([x, y]) => y.toFixed(4) + ',' + x.toFixed(4)).join(',')
  const filter = compact
    ? [south, west, north, east].join(',')
    : 'around:' + (path.length === 1 ? '4000' : '1600') + ',' + coords
  url.searchParams.set(
    'data',
    '[out:json][timeout:12];nwr["amenity"~"^(fuel|charging_station)$"](' + filter + ');out center 600;',
  )
  const r = await request(url, { headers, signal: signalFor(timeout) })
  check(r)
  const data = await r.json()
  if (data.remark || !Array.isArray(data.elements)) throw Error('provider')
  return {
    stops: rankStops(data.elements, path, km),
    truncated: data.elements.length >= 600,
    received: Date.now(),
  }
}

export const trips = Router()
const quota = rateLimit({ windowMs: 60000, limit: 30, message: { error: limited } })
const searches = rateLimit({ windowMs: 60000, limit: 6, message: { error: limited } })
trips.get('/providers', (_req, res) =>
  res.json({
    route: !!(ors || osrm),
    forecast: !!meteo,
    cities: !!photon,
    stops: !!overpass,
    engine: ors ? 'openrouteservice' : 'OSRM',
  }),
)
function failure(res: import('express').Response, e: unknown, message: string) {
  if (res.destroyed) return
  if (e instanceof Error && e.message === 'limited') res.status(429).json({ error: limited })
  else res.status(503).json({ error: message })
}
const fixed: XY[] = [
  [80.27, 13.08],
  [79.81, 11.94],
]
trips.get('/route', quota, async (_req, res) => {
  try {
    if (!ors && !osrm) throw Error()
    const { km, geometry } = await route(ors || '', fetch, fixed)
    res.json({ km, line: geometry.coordinates.map(([x, y]) => [y, x]) })
  } catch (e) {
    failure(res, e, 'Routing unavailable. Check your planned distance.')
  }
})
trips.get('/forecast', quota, async (_req, res) => {
  try {
    if (!meteo) throw Error()
    res.json(
      await Promise.all(
        fixed.map(async (p, i) => ({ city: i ? 'Puducherry' : 'Chennai', ...(await forecast(p)) })),
      ),
    )
  } catch (e) {
    failure(res, e, 'Current weather unavailable. Sample conditions shown.')
  }
})
trips.post('/places', quota, async (req, res) => {
  const { name } = z
    .object({ name: z.string().trim().min(2).max(100) })
    .strict()
    .parse(req.body)
  try {
    res.json(await places(name))
  } catch (e) {
    failure(res, e, 'City search unavailable. Try coordinates.')
  }
})
trips.post('/forecast', quota, async (req, res) => {
  const { coordinates } = pair.parse(req.body)
  try {
    if (!meteo) throw Error()
    res.json(await Promise.all(coordinates.map((p) => forecast(p))))
  } catch (e) {
    failure(res, e, 'Current weather unavailable.')
  }
})
trips.post('/route', quota, async (req, res) => {
  const { coordinates } = pair.parse(req.body)
  if (coordinates[0].every((n, i) => n === coordinates[1][i])) {
    res.status(400).json({ error: 'Enter a different valid destination.' })
    return
  }
  const abort = new AbortController()
  res.on('close', () => abort.abort())
  try {
    const road = await route(ors || '', fetch, coordinates, abort.signal)
    if (res.destroyed) return
    const id = randomUUID()
    prune()
    if (recent.size >= 150) recent.delete(recent.keys().next().value!)
    recent.set(id, {
      owner: req.sessionID,
      path: corridor(road.geometry.coordinates),
      km: road.km,
      expires: Date.now() + 600000,
    })
    res.json({ ...road, id, received: Date.now(), engine: ors ? 'openrouteservice' : 'OSRM' })
  } catch (e) {
    failure(res, e, 'Routing unavailable. Enter distance manually.')
  }
})
trips.post('/stops', searches, async (req, res) => {
  const input = z
    .union([z.object({ id: z.uuid() }).strict(), z.object({ point: coordinate }).strict()])
    .parse(req.body)
  const trip =
    'id' in input
      ? recent.get(input.id)
      : { owner: req.sessionID, path: [input.point], km: 0, expires: Infinity }
  if (!trip || trip.owner !== req.sessionID || trip.expires < Date.now()) {
    res.status(404).json({ error: 'Route expired. Search again.' })
    return
  }
  try {
    res.json(await stations(trip.path, trip.km))
  } catch (e) {
    failure(res, e, 'Station search unavailable. Please retry.')
  }
})
