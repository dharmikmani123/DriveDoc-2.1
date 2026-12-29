import { lazy, Suspense, useState, useEffect, useRef, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { parsePoint, type Fix, type Stop } from './location.mjs'
import { api, format, errorText } from './client'
import { litres } from '../../packages/contracts'
import { t, lang } from './i18n'
import { locale } from './language'
import { MapPin, Route, Fuel, PlugZap } from 'lucide-react'
const LocationPanel = lazy(() => import('./LocationPanel'))
type Place = { label: string; coordinates: [number, number] }
type Road = {
  km: number
  geometry: GeoJSON.LineString
  received: number
  id: string
  engine: string
}
type Reading = { temperature: number; time: string; zone: string }
type Stops = { stops: Stop[]; received: number; truncated: boolean }
const num = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: 2 })

export default function Planner() {
  const [inputs, write] = useState(['', ''])
  const [choices, suggest] = useState<Place[][]>([[], []])
  const [sourceEdit, edited] = useState(0)
  const [gps, setGps] = useState<Fix | null>(null)
  const [road, setRoad] = useState<Road | null>(null)
  const [busy, wait] = useState(false)
  const [message, say] = useState('')
  const [locations, setLocations] = useState<Place[]>([])
  const [manual, setManual] = useState(''),
    [mileage, setMileage] = useState(''),
    [price, setPrice] = useState('')
  const [kind, filter] = useState('all')
  const [focus, zoom] = useState<Stop | null>(null)
  const pending = useRef<AbortController | null>(null)
  const providers = useQuery({
    queryKey: ['providers'],
    queryFn: () =>
      api<{ route: boolean; forecast: boolean; engine: string; cities: boolean; stops: boolean }>(
        '/trip/providers',
      ),
  })
  const stations = useQuery({
    queryKey: ['route-stops', road?.id],
    enabled: !!road?.id && providers.data?.stops !== false,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    queryFn: ({ signal }) => api<Stops>('/trip/stops', { id: road!.id }, 'POST', undefined, signal),
  })
  const weather = useQuery({
    queryKey: ['temperatures', road?.id],
    enabled: !!road && !!providers.data?.forecast,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    queryFn: ({ signal }) =>
      api<Reading[]>(
        '/trip/forecast',
        { coordinates: locations.map((p) => p.coordinates) },
        'POST',
        undefined,
        signal,
      ),
  })
  const shown = useMemo(
    () => (stations.data?.stops || []).filter((s) => kind === 'all' || s.kind === kind),
    [stations.data, kind],
  )
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (!road) return
    const timer = setTimeout(() => {
      setRoad(null)
      zoom(null)
      say('Route expired. Search again.')
    }, 600000)
    return () => clearTimeout(timer)
  }, [road])
  function reset() {
    pending.current?.abort()
    pending.current = null
    wait(false)
    setRoad(null)
    say('')
    zoom(null)
    filter('all')
  }
  function enter(i: number, value: string, picked = false) {
    reset()
    if (i === 0) {
      setGps(null)
      edited((n) => n + 1)
    }
    write((old) => old.map((v, j) => (i === j ? value : v)))
    if (!picked) suggest((old) => old.map((v, j) => (i === j ? [] : v)))
  }
  async function request() {
    if (busy) return
    reset()
    if (gps?.time && Date.now() - gps.time >= 30000) {
      say('Refresh GPS or set a manual pin.')
      return
    }
    const ctl = (pending.current = new AbortController())
    const post = <T,>(path: string, body: unknown) =>
      api<T>('/trip/' + path, body, 'POST', undefined, ctl.signal)
    wait(true)
    try {
      const resolved: Place[] = []
      for (const [i, value] of inputs.entries()) {
        const q = value.trim()
        const point = i === 0 && gps ? gps : parsePoint(q)
        if (point) {
          resolved.push({ label: q, coordinates: [point.lng, point.lat] })
          continue
        }
        const existing = choices[i].find((p) => p.label === q)
        if (existing) {
          resolved.push(existing)
          continue
        }
        if (providers.data?.cities === false) {
          say('City search unavailable. Try coordinates.')
          return
        }
        const cities = await post<Place[]>('places', { name: q })
        if (ctl.signal.aborted) return
        if (!cities.length) {
          say(i ? 'Destination city not found.' : 'Source city not found.')
          return
        }
        suggest((old) => old.map((v, j) => (i === j ? cities : v)))
        write((old) => old.map((v, j) => (i === j ? cities[0].label : v)))
        resolved.push(cities[0])
      }
      const coordinates = resolved.map((p) => p.coordinates)
      if (coordinates[0].every((n, i) => coordinates[1][i] === n)) {
        say('Enter a different valid destination.')
        return
      }
      const result = await post<Road>('route', { coordinates })
      if (!ctl.signal.aborted) {
        setLocations(resolved)
        setRoad(result)
      }
    } catch (e) {
      if (!ctl.signal.aborted) say(errorText(e))
    } finally {
      if (pending.current === ctl) {
        pending.current = null
        wait(false)
      }
    }
  }
  const distance = road?.km ?? Number(manual)
  const estimate = [distance, +mileage, +price].every((n) => n > 0 && Number.isFinite(n))
    ? litres(distance, +mileage, +price)
    : null
  return (
    <div className="planner">
      <section className="panel route-form">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void request()
          }}
        >
          {inputs.map((value, i) => (
            <div className="endpoint" key={i}>
              <label>
                <span>
                  {i ? 'B' : 'A'} · {t(i ? 'Destination city' : 'Source city')}
                </span>
                <input
                  aria-label={t(i ? 'Destination city' : 'Source city')}
                  placeholder={t('City or coordinates')}
                  value={value}
                  autoComplete="off"
                  maxLength={180}
                  minLength={2}
                  required
                  onChange={(e) => enter(i, e.target.value)}
                />
              </label>
              {choices[i].length > 1 && (
                <details>
                  <summary>
                    {t('Matches')} ({choices[i].length})
                  </summary>
                  <select
                    aria-label={t('Matches') + ' ' + (i + 1)}
                    value={value}
                    onChange={(e) => enter(i, e.target.value, true)}
                  >
                    {choices[i].map((c) => (
                      <option key={c.label}>{c.label}</option>
                    ))}
                  </select>
                </details>
              )}
            </div>
          ))}
          <button
            disabled={
              busy || !inputs.every((s) => s.trim().length >= 2) || providers.data?.route === false
            }
          >
            <Route size={19} />
            {t(busy ? 'Finding route…' : 'Get driving route')}
          </button>
        </form>
        <small>
          {t(
            'Photon receives city names. Routing and weather services receive endpoints. Overpass receives the route area or a simplified route.',
          )}
        </small>
        <div role="status">
          {message
            ? t(message)
            : providers.data?.route === false
              ? t('Routing unavailable. Enter distance manually.')
              : null}
        </div>
        {road && (
          <div className="route-summary">
            <b>{num(road.km)} km</b>
            <span>{locations.map((p) => p.label).join(' → ')}</span>
            <small>
              {format(road.received)} · {road.engine} · ©{' '}
              <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> ·{' '}
              <a href="https://www.openstreetmap.org/fixthemap">{t('Fix the map')}</a>
            </small>
            <button className="outline" onClick={reset}>
              {t('Use manual distance')}
            </button>
          </div>
        )}
      </section>
      <Suspense fallback={<p>{t('Opening map controls…')}</p>}>
        <LocationPanel
          sourceEdit={sourceEdit}
          lang={lang()}
          line={road?.geometry || null}
          stops={shown}
          focus={focus}
          onChange={(fix) => {
            if (fix?.time != null && (road || busy)) return
            reset()
            setGps(fix)
            write((old) => [fix ? fix.lat.toFixed(5) + ', ' + fix.lng.toFixed(5) : '', old[1]])
            suggest((old) => [[], old[1]])
          }}
        />
      </Suspense>
      <div className="grid">
        <section className="panel">
          <h2>
            <MapPin />
            {t('Fuel & charging')}
          </h2>
          {!road ? (
            <p>{t('Choose a route to find stops.')}</p>
          ) : (
            <>
              <div className="modes">
                {['all', 'fuel', 'ev'].map((key, i) => (
                  <button
                    key={key}
                    aria-pressed={key === kind}
                    onClick={() => {
                      filter(key)
                      zoom(null)
                    }}
                  >
                    {t(['All', 'Fuel', 'EV charging'][i])}
                  </button>
                ))}
              </div>
              <p role="status">
                {providers.data?.stops === false
                  ? t('Station search unavailable. Please retry.')
                  : stations.isFetching
                    ? t('Searching…')
                    : stations.isError
                      ? t(errorText(stations.error))
                      : !shown.length
                        ? t('No matching stops found.')
                        : null}
              </p>
              {stations.isError && <button onClick={() => stations.refetch()}>{t('Retry')}</button>}
              {stations.data && (
                <>
                  <small>
                    OpenStreetMap · {format(stations.data.received)}
                    <br />
                    {t(
                      'Approximate kilometre and distance from the route. Road access and availability are unverified.',
                    )}
                  </small>
                  {stations.data.truncated && <p>{t('Partial results')}</p>}
                  <div className="stoplist">
                    {shown.map((s) => (
                      <button
                        className="outline"
                        key={s.id}
                        onClick={() => {
                          zoom({ ...s })
                          document.querySelector('.dd-frame')?.scrollIntoView({ block: 'center' })
                        }}
                      >
                        {s.kind === 'fuel' ? <Fuel /> : <PlugZap />}
                        <span>
                          <strong>{s.name || t(s.kind === 'fuel' ? 'Fuel' : 'EV charging')}</strong>
                          <small>
                            {t(s.kind === 'fuel' ? 'Fuel' : 'EV charging')} · km {num(s.at)} ·{' '}
                            {Math.round(s.offset * 1000)} m {t('from route')}
                          </small>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </section>
        <section className="panel">
          <h2>
            <Fuel /> {t('Litre Lens')}
          </h2>
          <label>
            {t(road ? 'Road distance (km)' : 'Planned distance (km)')}
            <input
              type="number"
              readOnly={!!road}
              min=".01"
              step="any"
              value={road ? Number(road.km.toFixed(3)) : manual}
              onChange={(e) => setManual(e.target.value)}
            />
          </label>
          <label>
            {t('Mileage (km/L)')}
            <input
              type="number"
              min=".01"
              step="any"
              value={mileage}
              onChange={(e) => setMileage(e.target.value)}
            />
          </label>
          <label>
            {t('Fuel price (₹/L)')}
            <input
              type="number"
              min=".01"
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <h3 aria-live="polite">
            {estimate
              ? num(estimate.volume) + ' L · ₹' + num(estimate.cost)
              : t('Enter positive values')}
          </h3>
          <small>{t('Distance ÷ mileage × price. Excludes tolls.')}</small>
        </section>
      </div>
      {road && providers.data?.forecast && (
        <section className="panel">
          <h2>
            {t('Current weather')} ·{' '}
            <a className="link" href="https://open-meteo.com/">
              Open-Meteo
            </a>
          </h2>
          {weather.isError ? (
            <p>{t('Current weather unavailable.')}</p>
          ) : (
            weather.data?.map((r, i) => (
              <p key={i}>
                {locations[i].label} · <b>{r.temperature} °C</b> · {r.time.replace('T', ' ')} {r.zone}
              </p>
            )) || t('Checking…')
          )}
        </section>
      )}
    </div>
  )
}
