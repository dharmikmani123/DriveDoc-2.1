import path from 'node:path'
type Env = NodeJS.ProcessEnv
export const schema = 'drivedoc'
export function target(env: Env, migration = false) {
  const prod = env.NODE_ENV === 'production'
  const raw = migration ? env.MIGRATION_DATABASE_URL : env.DATABASE_URL
  const uri = raw || (!prod ? 'postgresql://postgres:local-only@127.0.0.1:54322/drivedoc_demo' : '')
  let url: URL
  try {
    url = new URL(uri)
  } catch {
    throw Error('Invalid database connection string')
  }
  const db = url.pathname.slice(1)
  const ref = env.SUPABASE_PROJECT_REF || ''
  const role = migration ? 'postgres' : 'drivedoc_runtime'
  const direct = url.hostname === 'db.' + ref + '.supabase.co' && url.username === role
  const pooler =
    /^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
    url.username === role + '.' + ref
  const local =
    ['localhost', '127.0.0.1', 'db'].includes(url.hostname) &&
    /^drivedoc_(demo|test_[a-f0-9]{16})$/.test(db)
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    url.search ||
    url.hash ||
    (env.DB_SCHEMA && env.DB_SCHEMA !== schema) ||
    (prod
      ? !/^[a-z0-9]{20}$/.test(ref) ||
        env.DB_SCHEMA !== schema ||
        db !== 'postgres' ||
        !url.password ||
        !['', '5432'].includes(url.port) ||
        !(direct || pooler) ||
        env.DEMO !== 'false' ||
        env.SUPABASE_URL !== 'https://' + ref + '.supabase.co'
      : !local)
  )
    throw Error('Unexpected database target')
  return {
    db,
    uri,
    prod,
    options: {
      connectionString: uri,
      max: 4,
      connectionTimeoutMillis: 6000,
      idleTimeoutMillis: 20000,
      statement_timeout: 10000,
      ssl: prod
        ? {
            rejectUnauthorized: true,
            ...(env.PG_CA_BASE64 ? { ca: Buffer.from(env.PG_CA_BASE64, 'base64').toString() } : {}),
          }
        : false,
    },
  }
}
export function settings(env: Env) {
  const db = target(env)
  const { prod } = db
  const port = Number(env.PORT || 3000)
  const origin = env.ORIGIN || env.RENDER_EXTERNAL_URL || 'http://localhost:' + port
  const bucket = env.SUPABASE_BUCKET || ''
  const secret = env.SESSION_SECRET || ''
  const key = env.SUPABASE_STORAGE_KEY || ''
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    new URL(origin).origin !== origin ||
    (prod &&
      (!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin) ||
        (env.RENDER_EXTERNAL_URL && env.RENDER_EXTERNAL_URL !== origin) ||
        secret.length < 32 ||
        key.length < 32 ||
        !key.startsWith('sb_secret_') ||
        bucket !== 'drivedoc-private' ||
        env.MIGRATION_DATABASE_URL ||
        env.ENABLE_AI === 'true' ||
        env.ENABLE_WEATHER === 'true' ||
        env.ORS_API_KEY ||
        env.WEATHER_API_KEY ||
        env.GEMINI_API_KEY)) ||
    (env.RENDER === 'true' && !prod)
  )
    throw Error('Invalid deployment settings')
  const dir = path.resolve(env.PRIVATE_DIR || '.data/pg22', db.db)
  if (
    ['dist', 'public', 'apps'].some((p) => dir.toLowerCase().startsWith(path.resolve(p).toLowerCase()))
  )
    throw Error('Use private local storage')
  return {
    ...db,
    port,
    origin,
    bucket,
    secret,
    key,
    dir,
    url: env.SUPABASE_URL || '',
    demo: !prod && env.DEMO !== 'false',
    bind: prod ? '0.0.0.0' : env.BIND_HOST || '127.0.0.1',
  }
}
