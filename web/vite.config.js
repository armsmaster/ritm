import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    proxy: { '/api': 'http://localhost:8090', '/kc': 'http://localhost:8090' }
  },
  build: {
    rollupOptions: {
      output: {
        entryFileNames: 'ui.js',
        assetFileNames: file => file.name?.endsWith('.css') ? 'ui.css' : 'assets/[name]-[hash][extname]'
      }
    }
  }
})
