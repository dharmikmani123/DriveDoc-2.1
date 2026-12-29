const { buildSync } = require('esbuild')
buildSync({ entryPoints: ['apps/web/help.ts'], bundle: true, minify: true, outfile: 'dist/help.js' })
