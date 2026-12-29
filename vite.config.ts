import { defineConfig } from 'vite'
export default defineConfig({
  root: 'apps/web',
  publicDir: 'static',
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: ['apps/web/index.html'],
      output: { entryFileNames: 'assets/[name]-[hash].js' },
    },
  },
})
