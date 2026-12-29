import { t } from './i18n'
import { lazy, Suspense, useEffect, useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { io, type Socket } from 'socket.io-client'
import { Link, useLocation } from 'react-router-dom'
import {
  type Actor,
  type Incident,
  type Chat,
  labels,
  terminal,
  names,
} from '../../packages/contracts'
import { type Session, api, format, csrf, errorText } from './client'
import { LocationCard } from './main'
const MapView = lazy(() => import('./TripMap'))
const route = (name: string) => (name === 'driver' ? '/demo' : name === 'desk' ? '/ops' : '/jobs')
function Roles({ session }: { session?: Session }) {
  const [err, setErr] = useState('')
  return (
    <section className="panel">
      <h2>{t('Choose a role')}</h2>
      <p>
        {t(
          'Use a separate browser profile for each role. Switching here signs this browser into the selected shared simulation account. Use fictional details only.',
        )}
      </p>
      {session?.demo ? (
        <div className="row">
          {names.map((name, i) => (
            <button
              className="outline"
              key={name}
              onClick={async () => {
                try {
                  await api('/auth/demo', { username: name })
                  sessionStorage.removeItem('issue')
                  location.assign(route(name))
                } catch (e) {
                  setErr(errorText(e))
                }
              }}
            >
              {[t('Driver'), t('Operator'), t('Ravi · Responder'), t('Nila · Responder')][i]}
            </button>
          ))}
        </div>
      ) : (
        <p>{t('Local simulation unavailable.')}</p>
      )}
      <p role="alert">{t(err)}</p>
    </section>
  )
}
function Start({ refresh }: { refresh: (id: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState(sessionStorage.getItem('issue') || '')
  const [error, setError] = useState(
    sessionStorage.pending ? 'Checking whether it was received' : '',
  )
  async function submit() {
    if (!navigator.onLine) {
      setError(
        sessionStorage.pending ? 'Checking whether it was received' : 'Unsent · You are offline',
      )
      return
    }
    setBusy(true)
    const draft = sessionStorage.pending
      ? JSON.parse(sessionStorage.pending)
      : { key: crypto.randomUUID(), data: { consent: true, captured: Date.now(), summary } }
    sessionStorage.pending = JSON.stringify(draft)
    try {
      const c = await api<Incident>('/cases', draft.data, 'POST', draft.key)
      sessionStorage.removeItem('pending')
      sessionStorage.removeItem('issue')
      setError('')
      refresh(c._id)
    } catch (e) {
      if ((e as { status: number }).status === 409) {
        sessionStorage.removeItem('pending')
        setError(errorText(e))
      } else setError('Checking whether it was received')
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="panel">
      <h2>{t('Flat tyre on the ECR')}</h2>
      <p>
        {t(
          'You’ve stopped on a fictional section of the Chennai to Puducherry route. Confirm the sample details to open a case.',
        )}
      </p>
      <LocationCard corrected={false} />
      <label>
        {t('Sample issue summary')}{' '}
        <input
          maxLength={180}
          value={summary}
          disabled={!!sessionStorage.pending}
          onChange={(e) => setSummary(e.target.value)}
        />
      </label>
      <button onClick={submit} disabled={busy}>
        {sessionStorage.pending
          ? t('Check & retry same request')
          : t('Share sample location & submit')}
      </button>
      <p role="status">{t(error)}</p>
    </article>
  )
}
function Shared() {
  const state = useQuery({
    queryKey: ['shared'],
    queryFn: () =>
      api<{ status: Incident['status']; updated: number; until: number }>('/status', {
        token: location.hash.slice(1),
      }),
    refetchInterval: 5000,
    retry: false,
  })
  return (
    <article className="panel">
      <h1>{t('Shared status')}</h1>
      {state.error ? (
        <p>{t('Link expired, revoked or unavailable.')}</p>
      ) : (
        state.data && (
          <>
            <h2>{t(labels[state.data.status])}</h2>
            <p>
              {t('Last confirmed')} {format(state.data.updated)} {t('· Expires')}{' '}
              {format(state.data.until)}
            </p>
          </>
        )
      )}
    </article>
  )
}
function ChatPanel({ c, reload }: { c: Incident; reload: () => void }) {
  const [messages, setMessages] = useState<Chat[]>([])
  const [online, setOnline] = useState(false)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const sock = useRef<Socket | null>(null)
  const cursor = useRef(0)
  const pending = useRef<{ mid: string; text: string; attachment?: string } | null>(null)
  const base = '/cases/' + c._id + '/chat'
  useEffect(() => {
    let active = true
    const socket = io({ transports: ['websocket'], auth: { csrf }, reconnectionAttempts: 6 })
    sock.current = socket
    async function sync() {
      try {
        let page: Chat[]
        do {
          page = await api<Chat[]>(base + '?after=' + cursor.current)
          if (!active) return
          const fresh = page.filter((m) => m.seq > cursor.current)
          if (fresh.length) {
            cursor.current = fresh.at(-1)!.seq
            setMessages((old) => [...old, ...fresh])
          }
        } while (page.length === 40)
      } catch {
        if (active) setOnline(false)
      }
    }
    socket.on('connect', () =>
      socket.emit('watch', { caseId: c._id, cursor: cursor.current }, (ack: { ok: boolean }) => {
        setOnline(ack.ok)
        reload()
        void sync()
      }),
    )
    socket.on('disconnect', () => setOnline(false))
    socket.on('changed', () => {
      reload()
      void sync()
    })
    void sync()
    const poll = setInterval(() => {
      if (!document.hidden) void sync()
    }, 8000)
    return () => {
      active = false
      clearInterval(poll)
      socket.disconnect()
    }
  }, [c._id, base])
  async function send(form: HTMLFormElement) {
    setBusy(true)
    setError('')
    try {
      if (!pending.current) {
        const file = new FormData(form).get('file') as File
        let attachment: string | undefined
        if (file.size) {
          const f = new FormData()
          f.append('file', file)
          f.append('caseId', c._id)
          attachment = (await api<{ _id: string }>('/files', f))._id
        }
        pending.current = { mid: crypto.randomUUID(), text, attachment }
      }
      const msg = pending.current
      const ack = await sock.current
        ?.timeout(2500)
        .emitWithAck('send', { caseId: c._id, message: msg })
        .catch(() => null)
      if (!ack?.ok) await api(base, msg)
      pending.current = null
      form.reset()
      setText('')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel">
      <h3>{t('Case chat')}</h3>
      <small>{online ? t('Live updates') : t('Reconnecting · checking every 8 seconds')}</small>
      <div className="messages" aria-live="polite">
        {messages.map((m) => (
          <p key={m.mid}>
            <b>{m.sender}</b> · {format(m.at)}
            <br />
            {m.text}{' '}
            {m.attachment && (
              <a className="link" href={'/api/v1/files/' + m.attachment}>
                {m.filename}
              </a>
            )}
          </p>
        ))}
      </div>
      {!terminal.includes(c.status) && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send(e.currentTarget)
          }}
        >
          <input
            aria-label={t('Message')}
            placeholder={t('Message the team')}
            maxLength={800}
            value={text}
            required
            onChange={(e) => {
              pending.current = null
              setText(e.target.value)
            }}
          />
          <input
            aria-label={t('Attachment')}
            type="file"
            name="file"
            accept=".jpg,.jpeg,.png,.pdf"
            onChange={() => (pending.current = null)}
          />
          <button disabled={!text.trim() || busy}>{t('Send message')}</button>
        </form>
      )}
      <p role="alert">{t(error)}</p>
    </section>
  )
}
function Details({ c, user, reload }: { c: Incident; user: Actor; reload: () => void }) {
  const [error, setError] = useState('')
  const [url, setURL] = useState('')
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [routeOn, setRouteOn] = useState(true)
  const role = user.role
  const d = role === 'driver',
    op = role === 'operator',
    r = role === 'responder',
    s = c.status
  const closed = terminal.includes(s)
  const path = '/cases/' + c._id
  async function act(action: string, targets: string[] = []) {
    setBusy(true)
    setError('')
    try {
      await api(path + '/events', { action, targets, reason, version: c.version })
      setReason((current) => (current === reason ? '' : current))
    } catch (e) {
      setError(errorText(e))
    } finally {
      reload()
      setBusy(false)
    }
  }
  function button(action: string, title: string, targets?: string[]) {
    return (
      <button disabled={busy} onClick={() => act(action, targets)}>
        {title}
      </button>
    )
  }
  const next = {
    received: t('An operator must take the case.'),
    review: c.corrected
      ? t('Operator can choose a responder.')
      : t('Driver must confirm the road direction.'),
    offered: t('A responder must accept the offer.'),
    accepted: t('Waiting for departure confirmation.'),
    travel: t('Waiting for arrival confirmation.'),
    arrived: t('Record the outcome to finish.'),
    resolved: d
      ? t('Download the case record below.')
      : t('The driver can download the case record.'),
    cancelled: t('Open a new case or use roadside help.'),
    unavailable: t('Use roadside help for other options.'),
  }
  const options = [...(c.options || [])]
  if (!routeOn) options.sort((a, b) => a.km - b.km)
  async function share(revoke: boolean) {
    try {
      const data = await api<{ token: string }>(path + '/share', { revoke })
      setURL(data.token ? location.origin + '/status#' + data.token : '')
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <div className="column">
      <article className="panel">
        <small>
          #{c._id.slice(0, 8)} · {t(c.issue)} · {c.assigned || t('Unassigned')}
        </small>
        <h2 aria-live="polite">{t(labels[s])}</h2>
        <p>
          {next[s]}
          <br /> {t('Last confirmed')} {format(c.updated)} ·{' '}
          {Math.max(0, Math.floor((Date.now() - c.updated) / 60000))} {t('min ago')}
        </p>
        {c.location && (
          <>
            <LocationCard corrected={c.corrected} />
            <small>
              {c.location.coordinates.slice().reverse().join(', ')} · {format(c.captured)}
            </small>
            <p>{c.summary}</p>
          </>
        )}
        {d && ['received', 'review', 'offered'].includes(s) && (
          <>
            <p>{t('Confirm blue water tower · Toward Puducherry, southbound service road')}</p>
            {button(
              'correct',
              c.corrected ? t('Reconfirm location') : t('Correct landmark & direction'),
            )}
          </>
        )}
        {op && s === 'received' && button('review', t('Take case'))}
        {op && s === 'review' && (
          <>
            <h3>{t('Eligible technicians')}</h3>
            <label>
              <input type="checkbox" checked={routeOn} onChange={() => setRouteOn(!routeOn)} />{' '}
              {t('Use synthetic road times')}
            </label>
            {options.map((a) => (
              <div key={a.id} className="choice">
                <b>
                  {a.name} · {a.km} {t('km straight line')}{' '}
                </b>
                <p>
                  {t(a.via)} ·{' '}
                  {routeOn && a.minutes ? a.minutes + ' ' + t('min by road') : t('ETA unknown')}
                </p>
                {button('offer', t('Offer to') + ' ' + a.name, [a.id])}
              </div>
            ))}
            {options.length > 1 &&
              button(
                'offer',
                t('Offer to both'),
                options.map((a) => a.id),
              )}
            {!options.length && <p>{t('No eligible technicians. Record the reason below.')}</p>}
          </>
        )}
        {s === 'offered' && (
          <p>
            {Date.now() >= c.deadline!
              ? t('Expired · operator review needed')
              : t('Offer closes') + ' ' + format(c.deadline!)}
          </p>
        )}
        {!closed && (!r || s === 'arrived' || s === 'offered') && (
          <label>
            {t('Reason or completion outcome')}{' '}
            <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        <div className="row">
          {d && !closed && s !== 'arrived' && button('cancel', t('Cancel request'))}
          {op &&
            ['review', 'offered'].includes(s) &&
            button('unavailable', t('No responder available'))}
          {op &&
            ['accepted', 'travel', 'offered'].includes(s) &&
            button('reassign', t('Withdraw & reassign'))}
          {op &&
            s === 'offered' &&
            Date.now() >= c.deadline! &&
            button('expire', t('Close expired offer'))}
          {r && s === 'offered' && (
            <>
              {button('accept', t('Accept offer'))}
              {button('decline', t('Decline'))}
            </>
          )}
          {r && s === 'accepted' && button('depart', t('Confirm departure'))}
          {r && s === 'travel' && button('arrive', t('Record arrival'))}
          {r && s === 'arrived' && button('resolve', t('Complete job'))}
        </div>
        <p role="alert">{t(error)}</p>
        {d && (
          <>
            <a className="link" href={'/api/v1' + path + '/summary'}>
              {t('Download private summary')}
            </a>
            <div className="row">
              <button className="outline" onClick={() => share(false)}>
                {' '}
                {t('Create 10-minute status link')}
              </button>
              <button className="outline" onClick={() => share(true)}>
                {' '}
                {t('Revoke link')}
              </button>
            </div>
            {url && (
              <input
                readOnly
                aria-label={t('Status link')}
                value={url}
                onFocus={(e) => e.target.select()}
              />
            )}
          </>
        )}
      </article>
      {c.history.length > 0 && (
        <>
          <article className="panel">
            <h3>{t('Timeline')}</h3>
            <ol>
              {c.history.map((e, i) => (
                <li key={i}>
                  <b>{t(labels[e.status])}</b> · {t(e.action)}
                  <br />
                  {e.actor} · {format(e.at)} {e.reason}
                </li>
              ))}
            </ol>
          </article>
          <ChatPanel c={c} reload={reload} />
        </>
      )}
    </div>
  )
}
export default function Cases({ session }: { session?: Session }) {
  const path = useLocation().pathname
  const actor = session?.actor
  const [filter, setFilter] = useState('')
  const [selected, select] = useState('')
  const [map, setMap] = useState(false)
  const queue = useQuery({
    queryKey: ['cases', actor?.username],
    queryFn: () => api<Incident[]>('/cases'),
    enabled: !!actor?.demo && path !== '/status',
    refetchInterval: 5000,
    retry: false,
  })
  if (path === '/status') return <Shared />
  if (!actor?.demo || route(actor.username) !== path)
    return (
      <>
        <h1>{t('Try a breakdown demo')}</h1>
        <p>
          {t(
            'Chennai to Puducherry · Start as the driver. Correct the landmark, then open the operator and responder views in separate profiles.',
          )}
        </p>
        <Roles session={session} />
      </>
    )
  const list = (queue.data || []).filter((c) =>
    (t(labels[c.status]) + ' ' + t(c.issue) + ' ' + c.assigned + ' ' + c._id)
      .toLowerCase()
      .includes(filter.toLowerCase()),
  )
  const current = list.find((c) => c._id === selected) || list[0]
  const reload = () => {
    void queue.refetch()
  }
  return (
    <>
      <h1>
        {actor.role === 'driver'
          ? t('Your breakdown')
          : actor.role === 'operator'
            ? t('Operator desk')
            : t('My jobs')}
      </h1>
      <div className="row">
        <b>
          {actor.username} · {queue.data?.filter((c) => !terminal.includes(c.status)).length || 0}{' '}
          {t('open')}{' '}
        </b>
        <button className="outline" onClick={reload}>
          {t('Refresh')}
        </button>
        {actor.role === 'operator' && (
          <button className="outline" onClick={() => setMap(!map)}>
            {map ? t('List view') : t('Map view')}
          </button>
        )}
        <Link className="link" to="/account">
          {t('Switch role')}
        </Link>
      </div>
      {queue.error && (
        <p role="alert">
          {t('Connection lost. Showing last confirmed data. Refresh to reconnect.')}
        </p>
      )}
      <div className="split">
        <div className="column">
          {actor.role === 'driver' &&
            !queue.isLoading &&
            (!queue.data?.some((c) => !terminal.includes(c.status)) || sessionStorage.pending) && (
              <Start
                refresh={(id) => {
                  select(id)
                  setFilter('')
                  reload()
                }}
              />
            )}
          <input
            aria-label={t('Filter cases')}
            placeholder={t('Filter by status, issue or name')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {map && (
            <div className="panel schematic">
              <small>{t('Sample corridor · All cases at KM 56')}</small>
              <Suspense fallback={<p>{t('Chennai → KM 56 → Puducherry')}</p>}>
                <MapView caseCount={list.length} />
              </Suspense>
            </div>
          )}
          {list.map((c) => (
            <button
              key={c._id}
              className={'case ' + (current === c ? 'active' : '')}
              onClick={() => select(c._id)}
            >
              {t(c.issue)} · {t(labels[c.status])}
              <small>
                #{c._id.slice(0, 8)} · {Math.floor((Date.now() - c.created) / 60000)} {t('min ·')}{' '}
                {c.assigned || t('Unassigned')}
              </small>
            </button>
          ))}
        </div>
        {current ? (
          <Details key={current._id} c={current} user={actor} reload={reload} />
        ) : (
          <div className="panel">
            <h2>{queue.isLoading ? t('Checking cases…') : t('No matching cases')}</h2>
            <p>{t('New updates will appear here.')}</p>
          </div>
        )}
      </div>
    </>
  )
}
export { Roles }
