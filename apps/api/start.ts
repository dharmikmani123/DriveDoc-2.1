import express, { type ErrorRequestHandler } from 'express'
import { createServer } from 'node:http'
import session from 'express-session'
import pgSession from 'connect-pg-simple'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import compression from 'compression'
import bcrypt from 'bcryptjs'
import { cleanup, verifyBucket } from './storage'
import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { Server } from 'socket.io'
import { z } from 'zod'
import { config } from './config'
import { connect, pool, userByName } from './models'
import { type Actor, names, authInput, watchInput, chatInput } from '../../packages/contracts'
import { ensure, incidentRoutes, shared, getCase, replay, postChat } from './incidents'
import { trips } from './trip'
import { files } from './files'
declare module 'express-session' {
  interface SessionData {
    actor?: Actor
    csrf: string
  }
}
const app = express()
const server = createServer(app)
const io = new Server(server, {
  serveClient: false,
  maxHttpBufferSize: 4096,
  allowRequest: (req, cb) => cb(null, ready && config.demo && req.headers.origin === config.origin),
})
if (config.prod) app.set('trust proxy', 1)
app.disable('x-powered-by')
app.use(
  helmet({
    strictTransportSecurity: config.prod ? undefined : false,
    contentSecurityPolicy: {
      directives: {
        'upgrade-insecure-requests': config.prod ? [] : null,
        'connect-src': ["'self'", config.origin.replace(/^http/, 'ws')],
        'img-src': ["'self'", 'data:', 'https://tile.openstreetmap.org'],
      },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }),
  compression(),
)
let ready = false
app.use((req, res, next) => {
  const request = randomUUID()
  res.set('X-Request-ID', request).set('Cache-Control', 'no-store')
  res.on('finish', () =>
    console.log(JSON.stringify({ request, method: req.method, status: res.statusCode })),
  )
  next()
})
app.get('/live', (_req, res) => res.json({ ok: true }))
app.get('/ready', async (_req, res) => {
  if (!ready) return res.sendStatus(503)
  try {
    await connect()
    await verifyBucket()
    res.sendStatus(200)
  } catch {
    res.sendStatus(503)
  }
})
const root = path.resolve('dist')
const redirects: Record<string, string> = {
  index: '',
  services: 'trip',
  emergency: 'help',
  'thank-you': 'help',
  admin: 'ops',
  chat: 'demo',
  login: 'account',
  documents: 'garage',
  trafics: 'trip',
  weather: 'trip',
  fuel: 'trip',
  spanner: 'spanner',
  speed: 'tools',
  soute: 'tools',
  aboutus: 'about',
}
for (const [old, destination] of Object.entries(redirects))
  app.get('/' + old + '.html', (_req, res) => res.redirect(308, '/' + destination))
const publicFiles = [
  'coast.webm',
  'coast.jpg',
  'poster.webp',
  'help.js',
  'help.css',
  'sw.js',
  'mark.svg',
]
for (const name of publicFiles)
  app.get('/' + name, (_req, res) => res.sendFile(path.join(root, name), { cacheControl: false }))
app.use(
  '/assets',
  express.static(path.join(root, 'assets'), { index: false, redirect: false, fallthrough: true }),
)
app.get('/help', (_req, res) => res.sendFile(path.join(root, 'help.html'), { cacheControl: false }))
app.get(
  [
    '/',
    '/trip',
    '/garage',
    '/tools',
    '/about',
    '/spanner',
    '/account',
    '/signup',
    '/demo',
    '/ops',
    '/jobs',
    '/status',
  ],
  (_req, res) => res.sendFile(path.join(root, 'index.html'), { cacheControl: false }),
)
const api = express.Router()
app.use(
  '/api/v1',
  (_req, res, next) => {
    if (!ready) {
      res.status(503).json({ error: 'Database unavailable' })
      return
    }
    next()
  },
  api,
)
api.use(rateLimit({ windowMs: 60000, limit: 300 }), express.json({ limit: '12kb' }))
function identity() {
  const Store = pgSession(session)
  const store = new Store({
    pool,
    schemaName: 'drivedoc',
    tableName: 'sessions',
    ttl: 28800,
    createTableIfMissing: false,
    errorLog: () => console.error('Session storage unavailable'),
  })
  const sessions = session({
    name: 'dd.sid',
    secret: config.secret,
    store,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'strict', secure: config.prod, maxAge: 28800000 },
  })
  api.use(sessions)
  api.get('/session', (req, res) => {
    req.session.csrf ||= randomUUID()
    res.json({ actor: req.session.actor, csrf: req.session.csrf, demo: config.demo })
  })
  api.use((req, _res, next) => {
    if (req.method !== 'GET')
      ensure(
        req.get('origin') === config.origin &&
          req.session.csrf &&
          req.get('x-csrf') === req.session.csrf,
      )
    next()
  })
  api.use('/trip', trips)
  api.post('/status', async (req, res) => res.json(await shared(z.string().parse(req.body.token))))
  api.post('/auth/:mode', rateLimit({ windowMs: 60000, limit: 25 }), async (req, res) => {
    const mode = z.enum(['demo', 'login', 'register', 'logout']).parse(req.params.mode)
    if (mode === 'logout') {
      await new Promise<void>((resolve, reject) =>
        req.session.destroy((e) => (e ? reject(e) : resolve())),
      )
      res.clearCookie('dd.sid').json({ ok: true })
      return
    }
    let user
    if (mode === 'demo') {
      ensure(config.demo && ['localhost', '127.0.0.1'].includes(new URL(config.origin).hostname))
      user = await userByName(z.enum(names).parse(req.body.username), true)
      ensure(user, 404, 'Run the demo seed first')
    } else {
      const { username, password } = authInput.parse(req.body)
      if (mode === 'register') {
        ensure(
          !names.some((n) => n === username) && !(await userByName(username, false)),
          409,
          'Choose another username',
        )
        user = (
          await pool.query<Actor>(
            "INSERT INTO drivedoc.users(username,hash,role) VALUES($1,$2,'driver') RETURNING username,role,demo",
            [username, await bcrypt.hash(password, 12)],
          )
        ).rows[0]
      } else {
        user = await userByName(username, false)
        ensure(user && (await bcrypt.compare(password, user.hash)), 401, 'Check sign-in details')
      }
    }
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    )
    req.session.actor = { username: user.username, role: user.role, demo: user.demo }
    req.session.csrf = randomUUID()
    res.json(req.session.actor)
  })
  api.use(['/cases', '/garage', '/vehicles', '/files', '/spanner'], (req, _res, next) => {
    ensure(req.session.actor && (!req.session.actor.demo || config.demo), 401, 'Sign in first')
    next()
  })
  function notify(caseId: string) {
    for (const socket of io.sockets.sockets.values()) {
      if (!socket.rooms.has(caseId)) continue
      const req = socket.request as express.Request
      store.get(req.sessionID, async (err, data) => {
        try {
          ensure(!err && data?.actor)
          await getCase(caseId, data.actor)
          socket.emit('changed', { caseId })
        } catch {
          socket.leave(caseId)
        }
      })
    }
  }
  api.use('/cases', incidentRoutes(notify))
  api.use(files)
  io.engine.use((req: express.Request, res: express.Response, next: express.NextFunction) =>
    sessions(req, res, next),
  )
  io.use((socket, next) => {
    const req = socket.request as express.Request
    if (!config.demo || !req.session?.actor?.demo || req.session.csrf !== socket.handshake.auth.csrf)
      return next(Error('Unauthorized'))
    next()
  })
  io.on('connection', (socket) => {
    const req = socket.request as express.Request
    let count = 0
    const reset = setInterval(() => {
      count = 0
      store.get(req.sessionID, (e, s) => {
        if (e || !s?.actor) socket.disconnect(true)
      })
    }, 15000)
    socket.on('disconnect', () => clearInterval(reset))
    for (const action of ['watch', 'send'])
      socket.on(action, async (raw, ack) => {
        if (typeof ack !== 'function') return
        try {
          ensure(++count <= 30)
          await new Promise<void>((resolve, reject) =>
            req.session.reload((e) => (e ? reject(e) : resolve())),
          )
          const u = req.session.actor
          ensure(u?.demo)
          if (action === 'watch') {
            const { caseId, cursor } = watchInput.parse(raw)
            await getCase(caseId, u)
            for (const room of socket.rooms) if (room !== socket.id) socket.leave(room)
            await socket.join(caseId)
            ack({ ok: true, messages: await replay(caseId, cursor) })
          } else {
            const { caseId, message } = watchInput.extend({ message: chatInput }).parse(raw)
            const msg = await postChat(caseId, u, message)
            notify(caseId)
            ack({ ok: true, mid: msg.mid })
          }
        } catch {
          ack({ ok: false })
        }
      })
  })
}
const errorHandler: ErrorRequestHandler = (e, _req, res, _next) => {
  const code =
    e instanceof z.ZodError
      ? 400
      : e.name === 'MulterError'
        ? 413
        : e.code === '23505'
          ? 409
          : e.status || 500
  res.status(code).json({
    error: e.public
      ? e.message
      : code === 400
        ? 'Check your input'
        : code === 413
          ? 'File too large or invalid form'
          : code === 404
            ? 'Missing file'
            : 'Request could not be completed',
  })
}
async function boot() {
  if (!fs.existsSync(path.join(root, 'index.html'))) throw Error('Build the web app first')
  // Public help must work even during database maintenance.
  server.listen(config.port, config.bind)
  while (true) {
    try {
      await connect()
      await verifyBucket()
      break
    } catch {
      console.error(
        JSON.stringify({
          ready: false,
          error: 'Database schema or private bucket unavailable, retrying',
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
  }
  identity()
  void cleanup()
  setInterval(cleanup, 60000).unref()
  app.use((_req, res) => res.status(404).json({ error: 'Not found' }))
  app.use(errorHandler)
  ready = true
  console.log(JSON.stringify({ ready, port: config.port }))
}
boot().catch(() => {
  console.error('Startup failed. Check the build, database and indexes.')
  process.exit(1)
})
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    ready = false
    io.close(async () => {
      await pool.end()
      process.exit(0)
    })
  })
