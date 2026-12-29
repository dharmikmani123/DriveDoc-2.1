import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { parsePoint, type Fix } from './location.mjs'
import { api, format, errorText } from './client'
import { litres } from '../../packages/contracts'
import { t, lang } from './i18n'
import { locale } from './language'
import { MapPin, Route, Fuel } from 'lucide-react'
const LocationPanel = lazy(() => import('./LocationPanel'))
type Road = { km: number; geometry: GeoJSON.LineString; received: number }
export default function Planner() {
  const [point, select] = useState<Fix | null>(null)
  const [destination, edit] = useState('')
  const [manual, setManual] = useState('')
  const [mileage, setMileage] = useState('15')
  const [price, setPrice] = useState('100')
  const [road, setRoad] = useState<Road | null>(null)
  const [message, report] = useState('')
  const [busy, wait] = useState(false)
  const [stale, mark] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const providers = useQuery({
    queryKey: ['providers'],
    queryFn: () => api<{ route: boolean }>('/trip/providers'),
  })
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (point?.time == null) {
      mark(false)
      return
    }
    const remaining = point.time + 30000 - Date.now()
    mark(remaining <= 0)
    const timer = setTimeout(() => mark(true), Math.max(0, remaining))
    return () => clearTimeout(timer)
  }, [point])
  function reset() {
    pending.current?.abort()
    pending.current = null
    wait(false)
    setRoad(null)
    report('')
  }
  async function request() {
    if (busy || !point || !providers.data?.route) return
    if (point.time != null && Date.now() - point.time >= 30000) {
      mark(true)
      return
    }

    const end = parsePoint(destination)
    if (!end || (end.lat === point.lat && end.lng === point.lng)) {
      report('Enter a different valid destination.')
      return
    }
    reset()
    const controller = (pending.current = new AbortController())
    wait(true)
    try {
      const result = await api<Road>(
        '/trip/route',
        {
          coordinates: [
            [point.lng, point.lat],
            [end.lng, end.lat],
          ],
        },
        'POST',
        undefined,
        controller.signal,
      )
      if (!controller.signal.aborted) setRoad(result)
    } catch (e) {
      if (!controller.signal.aborted) report(errorText(e))
    } finally {
      if (pending.current === controller) {
        pending.current = null
        wait(false)
      }
    }
  }
  const distance = road?.km ?? Number(manual)
  const estimate = [distance, +mileage, +price].every((n) => n > 0 && Number.isFinite(n))
    ? litres(distance, +mileage, +price)
    : null
  const number = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: 2 })
  return (
    <div className="planner">
      <Suspense fallback={<p>{t('Opening map controls…')}</p>}>
        <LocationPanel
          lang={lang()}
          line={road?.geometry || null}
          onChange={(fix) => {
            // Freeze a requested route at the submitted fix. GPS updates never trigger a route.
            if (fix?.time == null) reset()
            select(fix)
          }}
        />
      </Suspense>
      <div className="grid">
        <section className="panel">
          <h2>
            <Route />
            {t('Driving route')}
          </h2>
          <p>
            {t(
              'Select a starting point above. Only a route request sends both points to OpenRouteService.',
            )}
          </p>
          <label>
            {t('Destination coordinates')}
            <input
              placeholder="11.9416, 79.8083"
              autoComplete="off"
              value={destination}
              onChange={(e) => {
                reset()
                edit(e.target.value)
              }}
            />
          </label>
          {providers.data?.route ? (
            <button disabled={!point || stale || busy || !destination} onClick={request}>
              <MapPin size={18} />
              {t(busy ? 'Finding route…' : 'Get driving route')}
            </button>
          ) : (
            <p>{t('Routing unavailable. Enter distance manually.')}</p>
          )}
          <div role="status">
            {stale && <p>{t('Refresh GPS or set a manual pin.')}</p>}
            {message && <p>{t(message)}</p>}
            {road && (
              <>
                <b>
                  {number(road.km)} km · {format(road.received)}
                </b>
                <ol>
                  {[road.geometry.coordinates[0], road.geometry.coordinates.at(-1)!].map(
                    ([x, y], i) => (
                      <li key={i}>
                        {t(i ? 'End' : 'Start')} · {y.toFixed(5)}, {x.toFixed(5)}
                      </li>
                    ),
                  )}
                </ol>
                <small>© openrouteservice.org by HeiGIT · © OpenStreetMap</small>
                <button className="outline" onClick={reset}>
                  {t('Use manual distance')}
                </button>
              </>
            )}
          </div>
        </section>
        <section className="panel">
          <h2>
            <Fuel />
            {t('Litre Lens')}
          </h2>
          <label>
            {t(road ? 'Road distance (km)' : 'Planned distance (km)')}
            <input
              type="number"
              readOnly={!!road}
              min=".01"
              step="any"
              value={road?.km ?? manual}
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
              ? number(estimate.volume) + ' L · ₹' + number(estimate.cost)
              : t('Enter positive values')}
          </h3>
          <small>{t('Distance ÷ mileage × price. Excludes tolls.')}</small>
        </section>
      </div>
    </div>
  )
}
