// Only use against your new Render preview. Never print or persist session material.
const { randomBytes } = require('node:crypto')
const origin = process.argv[2] || ''
const writes = process.argv[3] === '--synthetic'
let step = 'expected https://<service>.onrender.com with no trailing slash'
async function main() {
  if (!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin)) throw Error()
  let cookie = '',
    csrf = ''
  async function request(path, status = 200, body, method = body ? 'POST' : 'GET') {
    step = method + ' ' + path
    const multipart = body instanceof FormData
    const response = await fetch(origin + path, {
      method,
      headers: {
        Origin: origin,
        Cookie: cookie,
        'X-CSRF': csrf,
        ...(multipart ? {} : { 'Content-Type': 'application/json' }),
      },
      body: multipart ? body : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(120000),
    })
    if (response.status !== status) {
      step += ' returned ' + response.status
      throw Error()
    }
    const session = response.headers.get('set-cookie')
    if (session) {
      cookie = session.split(';')[0]
      if (
        !cookie.endsWith('=') &&
        !['secure', 'httponly', 'samesite=strict'].every((s) => session.toLowerCase().includes(s))
      )
        throw Error()
    }
    if (!response.headers.get('content-type')?.includes('application/json')) {
      await response.text()
      return
    }
    const result = await response.json()
    if (path === '/api/v1/session') {
      if (!cookie || !result.csrf || result.demo !== false) throw Error()
      csrf = result.csrf
    }
    return result
  }
  const api = (path, ...args) => request('/api/v1/' + path, ...args)
  for (const path of ['/live', '/ready', '/', '/help', '/trip', '/signup']) await request(path)
  await api('session')
  const providers = await api('trip/providers')
  if (['route', 'cities', 'forecast', 'stops'].some((k) => providers[k] !== false)) throw Error()
  await api('auth/demo', 403, { username: 'driver' })
  await api('garage', 401)
  console.log('HTTPS, readiness, pages, session cookie, provider and demonstration restrictions passed')
  if (!writes) return
  const account = {
    username: 'qa_' + randomBytes(8).toString('hex'),
    password: randomBytes(24).toString('hex'),
  }
  const original = cookie
  await api('auth/register', 200, account)
  if (cookie === original) throw Error()
  await api('session')
  const car = await api('vehicles', 200, { name: 'Fictional QA car', fuel: 'Electric' })
  await api('auth/logout', 200, {})
  await api('session')
  await api('auth/login', 200, account)
  await api('session')
  if (!(await api('garage')).vehicles.some((v) => v._id === car._id)) throw Error()
  const form = new FormData()
  form.set('expiry', '2030-02-01')
  form.set(
    'file',
    new Blob(
      [
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          'base64',
        ),
      ],
      { type: 'image/png' },
    ),
    'synthetic.png',
  )
  const file = await api('files', 200, form)
  if (!file.quarantine || !file._id) throw Error()
  await api('files/' + file._id, 403)
  await api('files/' + file._id, 200, undefined, 'DELETE')
  if ((await api('garage')).documents.some((d) => d._id === file._id)) throw Error()
  await api('auth/logout', 200, {})
  await api('garage', 401)
  console.log(
    'Synthetic signup, login, vehicle, quarantined upload, denied download, metadata deletion and logout passed',
  )
}
main().catch(() => {
  console.error('Preview verification failed at ' + step)
  process.exitCode = 1
})
