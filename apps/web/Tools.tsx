import { t } from './i18n'
import { locale } from './language'
import { lazy, Suspense, useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { api, type Session, errorText } from './client'
import { Roles } from './Cases'
import { expiry, isRisk, litres, type analysisSchema } from '../../packages/contracts'
import type { z } from 'zod'
const Planner = lazy(() => import('./Planner'))
const MapView = lazy(() => import('./TripMap'))
function Account({ session }: { session?: Session }) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState('')
  async function auth(data?: FormData) {
    try {
      await api(
        '/auth/' + (!data ? 'logout' : register ? 'register' : 'login'),
        data ? Object.fromEntries(data) : {},
      )
      sessionStorage.clear()
      location.assign(data ? '/garage' : '/account')
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <>
      <h1>{session?.actor ? t('Your account') : register ? t('Create an account') : t('Sign in')}</h1>
      <div className="grid">
        <section className="panel">
          {session?.actor ? (
            <>
              <p>
                {session.actor.username} ·{' '}
                {t(session.actor.role[0].toUpperCase() + session.actor.role.slice(1))}
              </p>
              <button onClick={() => auth()}>{t('Sign out')}</button>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void auth(new FormData(e.currentTarget))
              }}
            >
              <label>
                {t('Username')}{' '}
                <input required pattern="[a-z0-9_\-]{4,32}" autoComplete="username" name="username" />
              </label>
              <small>{t('4–32 lowercase letters, numbers, _ or -')}</small>
              <label>
                {t('Password')}{' '}
                <input
                  type="password"
                  name="password"
                  required
                  minLength={12}
                  maxLength={64}
                  autoComplete={register ? 'new-password' : 'current-password'}
                />
              </label>
              <small>{t('12–64 characters · maximum 72 bytes')}</small>
              <button>{register ? t('Create driver account') : t('Sign in')}</button>
              <button type="button" className="outline" onClick={() => setRegister(!register)}>
                {register ? t('Already registered?') : t('Register as a driver')}
              </button>
            </form>
          )}
          <p role="alert">{t(error)}</p>
        </section>
        {session?.demo && <Roles session={session} />}
      </div>
    </>
  )
}
type GarageData = {
  vehicles: { name: string; fuel: string; _id: string }[]
  documents: { _id: string; expiry: string; done: boolean; filename: string; quarantine: boolean }[]
}
function Garage({ session }: { session?: Session }) {
  const user = session?.actor
  const garage = useQuery({
    queryKey: ['garage', user?.username],
    queryFn: () => api<GarageData>('/garage'),
    enabled: user?.role === 'driver',
  })
  const [msg, setMsg] = useState('')
  async function save(path: string, data?: unknown, method = 'POST', form?: HTMLFormElement) {
    try {
      await api(path, data, method)
      form?.reset()
      setMsg('Saved')
      await garage.refetch()
    } catch (e) {
      setMsg(errorText(e))
    }
  }
  if (user?.role !== 'driver')
    return (
      <>
        <h1>{t('My garage')}</h1>
        <p>{t('Sign in as a driver to manage personal documents and vehicle details.')}</p>
        <Link className="btn" to="/account">
          {t('Driver sign in')}
        </Link>
      </>
    )
  return (
    <>
      <h1>{t('My garage')}</h1>
      <p>
        {t('Personal copies · In-app reminders only.')}{' '}
        {user.demo && t('This is a shared demo account. Use synthetic files only.')}{' '}
        <a className="link" href="https://www.digilocker.gov.in/">
          {t('Visit DigiLocker ↗')}
        </a>
      </p>
      <p role="status">{t(msg || (garage.error ? errorText(garage.error) : ''))}</p>
      <div className="grid">
        <article className="panel">
          <h2>{t('Vehicles')}</h2>
          {garage.data?.vehicles.map((v) => (
            <p key={v._id}>
              {v.name} · {t(v.fuel)}
            </p>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void save(
                '/vehicles',
                Object.fromEntries(new FormData(e.currentTarget)),
                'POST',
                e.currentTarget,
              )
            }}
          >
            <label>
              {t('Vehicle name')} <input name="name" minLength={2} maxLength={60} required />
            </label>
            <label>
              {t('Power')}{' '}
              <select name="fuel">
                <option value="Petrol">{t('Petrol')}</option>
                <option value="Diesel">{t('Diesel')}</option>
                <option value="Electric">{t('Electric')}</option>
              </select>
            </label>
            <button>{t('Add vehicle')}</button>
          </form>
        </article>
        <article className="panel">
          <h2>{t('Renewals')}</h2>
          {garage.data?.documents.map((f) => (
            <div className="choice" key={f._id}>
              {f.quarantine ? (
                <span>
                  {f.filename} {t('· Awaiting review')}
                </span>
              ) : (
                <a className="link" href={'/api/v1/files/' + f._id}>
                  {f.filename}
                </a>
              )}
              <p>
                {f.expiry} · {t(expiry(f.expiry))}
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={!!f.done}
                  onChange={(e) => save('/files/' + f._id, { done: e.target.checked }, 'PATCH')}
                />{' '}
                {t('Renewal arranged')}
              </label>
              <button
                className="outline"
                onClick={() => {
                  if (confirm(t('Delete personal copy?')))
                    void save('/files/' + f._id, undefined, 'DELETE')
                }}
              >
                {' '}
                {t('Delete copy')}
              </button>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void save('/files', new FormData(e.currentTarget), 'POST', e.currentTarget)
            }}
          >
            <label>
              {t('PDF, JPEG or PNG · 5 MiB max')}{' '}
              <input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png" required />
            </label>
            <label>
              {t('Expires on · India time')} <input type="date" name="expiry" required />
            </label>
            <button>{t('Store personal copy')}</button>
          </form>
        </article>
      </div>
    </>
  )
}
export const stations = [
  {
    name: 'Lagoon fuel stop',
    kind: 'Petrol & diesel',
    km: 48,
    access: 'On route · southbound',
    point: [12.61, 80.2],
  },
  {
    name: 'Tower charging court',
    kind: 'CCS2 · 50 kW',
    km: 56,
    access: 'Nearby · road access unverified',
    point: [12.55, 80.21],
  },
  {
    name: 'Coast service plaza',
    kind: 'CCS2 · 30 kW',
    km: 105,
    access: 'On route · southbound',
    point: [12.16, 79.95],
  },
]
function Trip() {
  const [sample, setSample] = useState(false)
  return (
    <>
      <div className="trip-heading">
        <h1>{t('Plan a trip')}</h1>
        <div className="modes">
          <button aria-pressed={!sample} onClick={() => setSample(false)}>
            {t('My route')}
          </button>
          <button aria-pressed={sample} onClick={() => setSample(true)}>
            {t('Sample trip')}
          </button>
        </div>
      </div>
      {sample ? (
        <>
          <div className="notice">{t('Simulation · No real assistance will be sent')}</div>
          <Sample />
        </>
      ) : (
        <Planner />
      )}
    </>
  )
}
function Sample() {
  const [values, set] = useState([240, 15, 100]),
    [map, show] = useState(false),
    [query, filter] = useState('')
  const providers = useQuery({
    queryKey: ['providers'],
    queryFn: () => api<{ forecast: boolean; route: boolean }>('/trip/providers'),
  })
  const weather = useQuery({
    queryKey: ['forecast'],
    queryFn: () =>
      api<{ city: string; time: string; zone: string; temperature: number }[]>('/trip/forecast'),
    enabled: false,
    retry: false,
  })
  const stops = stations.filter((s) =>
    (s.name + ' ' + t(s.kind) + ' ' + t(s.access)).toLowerCase().includes(query.toLowerCase()),
  )
  const valid = values.every((n) => n > 0 && Number.isFinite(n))
  const estimate = valid ? litres(values[0], values[1], values[2]) : null
  return (
    <>
      <div className="eyebrow">{t('Sample itinerary · East Coast Road')}</div>
      <h2>{t('Chennai to Puducherry')}</h2>
      <p>
        {t(
          'Illustrative itinerary with detours. Station data is synthetic. Live availability is unknown.',
        )}
      </p>
      <div className="grid">
        <section className="panel">
          <h2>{t('Litre Lens')}</h2>
          {[t('Planned distance (km)'), t('Mileage (km/L)'), t('Fuel price (₹/L)')].map((label, i) => (
            <label key={i}>
              {label}
              <input
                type="number"
                min=".01"
                step="any"
                value={values[i] || ''}
                onChange={(e) => set(values.map((n, j) => (j === i ? +e.target.value : n)))}
              />
            </label>
          ))}
          <h2 aria-live="polite">
            {estimate
              ? Number(estimate.volume.toFixed(2)) +
                ' L · ₹' +
                estimate.cost.toLocaleString(locale(), { maximumFractionDigits: 2 })
              : t('Enter positive values')}
          </h2>
          <small>{t('Distance ÷ mileage × price. Excludes tolls.')}</small>
          <hr />
          {providers.data?.forecast ? (
            <button className="outline" disabled={weather.isFetching} onClick={() => weather.refetch()}>
              {' '}
              {t('Check current temperatures')}
            </button>
          ) : (
            <p>{t('Current weather unavailable.')}</p>
          )}
          {weather.error && <p role="status">{t(errorText(weather.error))}</p>}
          {weather.data?.map((v) => (
            <p key={v.city}>
              {v.city} · {v.time} {v.zone} · {v.temperature}°C
            </p>
          ))}
          {weather.data && (
            <a className="link" href="https://open-meteo.com/">
              {t('Weather data by Open-Meteo')}
            </a>
          )}
          <h3>{t('Sample forecast')}</h3>
          <p>
            {t('Chennai · 10 Jan 2026 · 08:00 IST · 26°C, clear')} <br />{' '}
            {t('Puducherry · 10 Jan 2026 · 13:00 IST · 30°C, cloudy')}
          </p>
        </section>
        <section className="panel">
          <h2>{t('Fuel & charging')}</h2>
          <input
            aria-label={t('Search stations')}
            placeholder={t('Search by stop, fuel or connector')}
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          <button className="outline" onClick={() => show(!map)}>
            {map ? t('Hide map') : t('View route map')}
          </button>
          {map && (
            <Suspense fallback={<p>{t('Opening sample route…')}</p>}>
              <MapView stops={stops} />
            </Suspense>
          )}
          {stops.map((s) => (
            <div className="choice" key={s.name}>
              <b>
                {s.name} · km {s.km}
              </b>
              <p>
                {t(s.kind)} · {t(s.access)}
                <br /> {t('Availability unknown')}
              </p>
            </div>
          ))}
          {!stops.length && <p>{t('No matching stops on this sample trip.')}</p>}
        </section>
      </div>
    </>
  )
}
function Spanner({ session }: { session?: Session }) {
  const [text, set] = useState(''),
    [preset, pick] = useState('Flat tyre'),
    [draft, edit] = useState<string>(),
    [msg, report] = useState(''),
    [answer, setAnswer] = useState<z.infer<typeof analysisSchema>>(),
    [danger, warn] = useState(false)
  const summary = draft ?? t(preset)
  const risk = isRisk(text + ' ' + (draft ?? preset)) || danger
  async function analyze(data: FormData) {
    report('Checking…')
    setAnswer(undefined)
    try {
      const result = await api<z.infer<typeof analysisSchema> & { risk?: boolean }>('/spanner', data)
      if (result.risk) warn(true)
      else {
        setAnswer(result)
        edit(result.summary)
      }
      report('')
    } catch (e) {
      report(errorText(e))
    }
  }
  return (
    <>
      <h1>{t('Smart Spanner')}</h1>
      <p>
        {t(
          'Describe what you notice. Only a qualified person on site can assess whether the vehicle is safe to drive.',
        )}
      </p>
      {risk && (
        <div className="panel" role="alert">
          {' '}
          {t('Seek human assistance now. For immediate danger, contact emergency services.')}{' '}
          <a className="link" href="/help">
            {t('Open roadside help')}
          </a>
        </div>
      )}
      <div className="grid">
        <section className="panel">
          <h2>{t('Issue summary')}</h2>
          <label>
            {t('Choose a symptom')}{' '}
            <select
              value={preset}
              onChange={(e) => {
                pick(e.target.value)
                edit(undefined)
              }}
            >
              {[
                'Flat tyre',
                'Battery problem',
                'Engine noise',
                'Brake failure',
                'Fuel leak',
                'Other',
              ].map((v) => (
                <option value={v} key={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Edit the description')}{' '}
            <textarea maxLength={180} value={summary} onChange={(e) => edit(e.target.value)} />
          </label>
          <a className="link" href="/help">
            {t('Roadside help')}
          </a>
          {session?.actor?.username === 'driver' && !risk && (
            <button
              onClick={() => {
                sessionStorage.setItem('issue', summary)
                location.assign('/demo')
              }}
            >
              {' '}
              {t('Use sample summary in demo')}
            </button>
          )}
        </section>
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault()
            if (!risk) void analyze(new FormData(e.currentTarget))
          }}
        >
          <h2>{t('Optional AI observation')}</h2>
          <label>
            {t('What do you notice?')}{' '}
            <textarea
              required
              name="text"
              maxLength={500}
              value={text}
              onChange={(e) => {
                set(e.target.value)
                warn(false)
                setAnswer(undefined)
              }}
            />
          </label>
          {!risk && (
            <>
              <label>
                {t('Close-up only · exclude people, plates, landmarks and documents')}{' '}
                <input type="file" accept="image/png,image/jpeg" name="image" />
              </label>
              <label>
                <input type="checkbox" required name="consent" value="yes" />{' '}
                {t('Send symptom keywords and this optional image to Google Gemini for analysis.')}
              </label>
              {session?.actor ? (
                <button>{t('Request observation')}</button>
              ) : (
                <Link className="link" to="/account">
                  {t('Sign in to request AI')}
                </Link>
              )}
              <p role="status">{t(msg)}</p>
              {answer && (
                <p>
                  {answer.observation}
                  <br />
                  {answer.uncertainty}
                  <br />
                  {answer.question}
                </p>
              )}
            </>
          )}
        </form>
      </div>
    </>
  )
}
function Legacy() {
  const [grams, set] = useState(100),
    [tracking, toggle] = useState(false),
    [speed, show] = useState('')
  useEffect(() => {
    if (!tracking) return
    if (!navigator.geolocation) {
      show('Location unavailable')
      return
    }
    const id = navigator.geolocation.watchPosition(
      (p) =>
        show(
          p.coords.speed == null
            ? t('Estimate unavailable')
            : (p.coords.speed * 3.6).toFixed(1) + ' km/h',
        ),
      () => show('GPS unavailable'),
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [tracking])
  return (
    <>
      <h1>{t('Road tools')}</h1>
      <div className="grid">
        <section className="panel">
          <h2>{t('GPS speed')}</h2>
          <p>{t('Passenger use only. Device estimates can lag or be unavailable.')}</p>
          <button onClick={() => toggle(!tracking)}>
            {tracking ? t('Stop GPS') : t('Estimate speed')}
          </button>
          <p>{tracking && t(speed)}</p>
        </section>
        <section className="panel">
          <h2>{t('Illustrative soot estimator')}</h2>
          <label>
            {t('Target soot (g)')}{' '}
            <input type="number" min="1" value={grams} onChange={(e) => set(+e.target.value)} />
          </label>
          <p>
            {grams > 0
              ? t('Bus') +
                ' ' +
                (grams * 1.455).toFixed(1) +
                ' km · ' +
                t('Bike') +
                ' ' +
                grams * 4 +
                ' km'
              : t('Enter a positive mass')}
          </p>
          <small>
            {t('Legacy assumptions per 100 g · bus 145.5 km, bike 400 km. Illustrative only.')}
          </small>
        </section>
      </div>
    </>
  )
}
export default function Tools({ session }: { session?: Session }) {
  switch (useLocation().pathname) {
    case '/trip':
      return <Trip />
    case '/garage':
      return <Garage session={session} />
    case '/account':
      return <Account session={session} />
    case '/spanner':
      return <Spanner session={session} />
    case '/tools':
      return <Legacy />
    default:
      return (
        <>
          <h1>{t('About DriveDoc')}</h1>
          <p>{t('Roadside location cards and a simulated coordination desk for the Indian coast.')}</p>
          <video controls muted playsInline preload="none" poster="/coast.jpg" src="/coast.webm" />
        </>
      )
  }
}
