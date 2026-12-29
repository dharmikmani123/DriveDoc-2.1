import { randomUUID, createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
const [action = 'dry', source = 'public/uploads', records, destination] = process.argv.slice(2)
const base = path.resolve(source)
const metadata = z.array(z.object({ fileUrl: z.string() }).passthrough())
function check(file: string) {
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Expected a regular file')
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}
function run() {
  if (action === 'restore') {
    const out = path.resolve(records)
    const manifest = JSON.parse(fs.readFileSync(path.join(base, 'manifest.json'), 'utf8'))
    const files = z
      .array(
        z.object({
          name: z.string().regex(/^[a-zA-Z0-9_. -]+$/),
          id: z.string().uuid(),
          hash: z.string(),
        }),
      )
      .parse(manifest.files)
    fs.mkdirSync(out, { mode: 0o700 })
    for (const f of files) {
      const file = path.join(base, f.id)
      if (check(file) !== f.hash || path.basename(f.name) !== f.name) throw Error('Invalid copy')
      fs.copyFileSync(file, path.join(out, f.name), fs.constants.COPYFILE_EXCL)
    }
    fs.writeFileSync(
      path.join(out, 'records.json'),
      JSON.stringify(metadata.parse(manifest.metadata)),
      { flag: 'wx' },
    )
    return
  }
  const names = fs.existsSync(base)
    ? fs
        .readdirSync(base, { withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => f.name)
    : []
  const data = records ? metadata.parse(JSON.parse(fs.readFileSync(records, 'utf8'))) : []
  const urls = new Set(names.map((n) => '/uploads/' + n))
  console.log(
    JSON.stringify({
      files: names.length,
      records: data.length,
      missing: data.filter((d) => !urls.has(d.fileUrl)).length,
    }),
  )
  if (action === 'dry') return
  if (action !== 'copy' || !records || !destination)
    throw Error(
      'Specify copy, offline upload directory, exported JSON and a fresh quarantine directory',
    )
  const out = path.resolve(destination)
  if (
    [out, base].some((dir) => ['public', 'dist', 'apps'].some((p) => dir.startsWith(path.resolve(p))))
  )
    throw Error('Use private offline copies')
  fs.mkdirSync(out, { mode: 0o700 })
  const files = names.map((name) => {
    if (!/^[a-zA-Z0-9_. -]+$/.test(name)) throw Error('Check file naming')
    const id = randomUUID(),
      src = path.join(base, name),
      dst = path.join(out, id)
    const hash = check(src)
    fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL)
    if (check(dst) !== hash) throw Error('Copy verification failed')
    return { id, name, hash }
  })
  fs.writeFileSync(
    path.join(out, 'manifest.json'),
    JSON.stringify({ state: 'quarantined', owner: null, files, metadata: data }),
    { flag: 'wx', mode: 0o600 },
  )
}
run()
