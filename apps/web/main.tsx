import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, Link, NavLink, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  ArrowRight,
  Pause,
  Play,
  Phone,
  Menu,
  X,
  Sun,
  Moon,
  MapPin,
  ChevronDown,
  UserRound,
} from 'lucide-react'
import { api, simulation, type Session } from './client'
import { incidentLocation } from '../../packages/contracts'
import './style.css'
import { readLanguage, activate, languageNames, type Lang } from './language'
import { t } from './i18n'
document.documentElement.lang = readLanguage()
const Scene = lazy(() => import('./Scene'))
const Cases = lazy(() => import('./Cases'))
const Tools = lazy(() => import('./Tools'))
function supportsGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
const query = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 3000 } } })
class SafeScene extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
export function LocationCard({ corrected = true }: { corrected?: boolean }) {
  return (
    <div className="location">
      <strong>
        <MapPin size={18} /> {corrected ? t(incidentLocation.landmark) : t('Water tower')}
      </strong>
      <p>
        {t(incidentLocation.road)}
        <br />
        {corrected ? t(incidentLocation.direction) : t('Carriageway unknown')}
        <br /> {t('Silver hatchback · Flat tyre')}
      </p>
      <small>{t('Sample fix · ±35 m')}</small>
    </div>
  )
}
function Home() {
  const [paused, setPaused] = useState(false)
  const [ended, end] = useState(false)
  const [replay, restart] = useState(0)

  const [visible, setVisible] = useState(true)
  const low =
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    (navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData ||
    navigator.hardwareConcurrency < 4
  const [failed, setFailed] = useState(() => !low && !supportsGL())
  useEffect(() => {
    const lost = () => setFailed(true)
    const observer = new IntersectionObserver(([e]) => setVisible(e.isIntersecting))
    observer.observe(document.querySelector('.story')!)
    addEventListener('dd-fallback', lost)
    return () => {
      observer.disconnect()
      removeEventListener('dd-fallback', lost)
    }
  }, [])
  return (
    <>
      <div className="story">
        <div className="scene" aria-hidden="true">
          {!low && !failed && (
            <SafeScene>
              <Suspense fallback={null}>
                <Scene paused={paused || !visible} replay={replay} onEnd={end} />
              </Suspense>
            </SafeScene>
          )}
        </div>
        <section className="shot opening">
          <div className="copy">
            <div className="eyebrow">
              <span /> {t('Roadside assistance · India')}{' '}
            </div>
            <h1>
              {t('Know where')} <br /> {t('you are.')} <br />
              <em>
                {t('Know who’s')} <br /> {t('coming.')}
              </em>
            </h1>
            <p>
              {t('Explain where you’ve stopped, call for help or follow a simulated roadside rescue.')}
            </p>
            <div className="row">
              <a className="btn" href="/help">
                <Phone size={19} /> {t('Roadside help')}
              </a>
              <Link className="btn outline" to="/demo">
                {t('Try the demo')} <ArrowUpRight size={20} />
              </Link>
            </div>
          </div>
        </section>
        <section className="shot">
          <div className="copy">
            <div className="eyebrow">{t('Sample location')}</div>
            <h2>
              {t('Which side of')} <br /> {t('the road?')}
            </h2>
            <p>
              {t('A landmark and direction can be more useful than a GPS dot on a divided highway.')}
            </p>
            <LocationCard />
            <a href="/help" className="link">
              {t('Make a location card')} <ArrowRight />
            </a>
          </div>
        </section>
        <section className="shot">
          <div className="copy">
            <div className="eyebrow">{t('Simulation · Two approaches')}</div>
            <h2>
              {t('Closer can')} <br /> {t('take longer.')}
            </h2>
            <p>
              {t(
                'Ravi is just 1.2 km away, across the median. Nila can reach the service road directly.',
              )}
            </p>
            <div className="compare">
              <b>{t('Ravi · 19 min')}</b>
              <b>{t('Nila · 9 min')}</b>
            </div>
            <Link to="/demo" className="btn">
              {t('Try a breakdown demo')} <ArrowRight />
            </Link>
          </div>
        </section>
        <div className="bar">
          <a href="#explore" className="skip">
            <ChevronDown size={18} /> {t('Skip scene')}
          </a>
          {!failed && !low && (
            <button
              className="round"
              aria-label={t(ended ? 'Replay scene' : paused ? 'Play scene' : 'Pause scene')}
              onClick={() => {
                if (ended) {
                  restart((n) => n + 1)
                  end(false)
                  setPaused(false)
                  scrollTo(0, 0)
                } else setPaused(!paused)
              }}
            >
              {paused || ended ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
        </div>
      </div>
      <section tabIndex={-1} id="explore" className="wrap">
        <h2>{t('Before you set out')}</h2>
        <div className="grid">
          {[
            ['trip', t('Plan a trip'), t('Estimate fuel and find charging stops.')],
            ['garage', t('My garage'), t('Keep track of documents and renewals.')],
            ['spanner', t('Smart Spanner'), t('Describe a problem for your technician.')],
            ['tools', t('Road tools'), t('View speed and emissions estimates.')],
            ['about', t('About DriveDoc'), t('Watch the highway film.')],
          ].map(([url, title, body]) => (
            <Link key={url} to={'/' + url} className="panel">
              <h3>
                {title} <ArrowUpRight size={20} />
              </h3>
              <p>{body}</p>
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}
function App() {
  const { pathname } = useLocation()
  const [language, change] = useState(readLanguage)
  const [menu, setMenu] = useState(false)
  const [day, setDay] = useState(false)
  const home = pathname === '/'
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => api<Session>('/session'),
    enabled: !home,
  })
  const s = session.data
  const sim =
    ['/ops', '/jobs', '/demo', '/status'].includes(pathname) || (pathname !== '/trip' && s?.actor?.demo)
  useEffect(() => {
    setMenu(false)
    scrollTo(0, 0)
  }, [pathname])
  return (
    <div className={!home && day ? 'day' : 'night'}>
      {sim && !home && <div className="notice">{t(simulation)}</div>}
      <header className={home ? 'heroNav' : ''}>
        <Link to="/" className="brand" aria-label="DriveDoc">
          <img src="/mark.svg" alt="" />
          DriveDoc
        </Link>
        <nav className={menu ? 'open' : ''}>
          {[
            ['/trip', t('Plan a trip')],
            ['/garage', t('My garage')],
            ['/spanner', t('Smart Spanner')],
            ['/demo', t('Demo')],
          ].map(([url, title]) => (
            <NavLink key={url} to={url}>
              {title}
            </NavLink>
          ))}
          <NavLink className="mobileAccount" to="/account">
            {t('Account')}
          </NavLink>
        </nav>
        <div className="actions">
          <select
            className="languages"
            aria-label={t('Language')}
            value={language}
            onChange={(e) => {
              const code = e.target.value as Lang
              activate(code)
              change(code)
            }}
          >
            {Object.entries(languageNames).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
          {!home && (
            <>
              <a href="/help" className="helpLink">
                {t('Roadside help')}
              </a>
              <button
                className="round"
                aria-label={t('Switch daylight mode')}
                onClick={() => {
                  setDay(!day)
                }}
              >
                {day ? <Moon /> : <Sun />}
              </button>
            </>
          )}
          <Link to="/account" className="account" aria-label={t('Account')}>
            <UserRound size={18} />
            <span>{s?.actor?.username || t('Sign in')}</span>
          </Link>
          <button
            className="menu round"
            aria-expanded={menu}
            aria-label={t('Menu')}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <Suspense fallback={<p className="wrap">{t('Opening…')}</p>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route
            path="*"
            element={
              <main className="wrap">
                {['/ops', '/jobs', '/demo', '/status'].includes(pathname) ? (
                  <Cases session={s} />
                ) : (
                  <Tools session={s} />
                )}
              </main>
            }
          />
        </Routes>
      </Suspense>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={query}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
)
