const { buildSync } = require('esbuild')
const { existsSync } = require('node:fs')
const entries = [
  'apps/api/start.ts',
  'apps/api/view.ts',
  'scripts/demo.ts',
  'scripts/migrate.ts',
  'scripts/inventory.ts',
  'tests/api.test.ts',
]
buildSync({
  entryPoints: entries.filter((name) => existsSync(name)),
  outdir: '.server',
  platform: 'node',
  packages: 'external',
  bundle: true,
  format: 'cjs',
  target: 'node22',
  sourcemap: true,
})
