import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { visualizer } from 'rollup-plugin-visualizer'

const VENDOR_GROUPS = [
  ['vendor-react', ['react', 'react-dom', 'react-router', 'react-router-dom', 'scheduler']],
  ['vendor-charts', ['recharts', 'd3-', 'victory-vendor']],
  ['vendor-flow', ['@xyflow']],
  ['vendor-qr', ['html5-qrcode']],
  ['vendor-data', ['@reduxjs', 'react-redux', 'redux', 'immer', 'reselect', '@tanstack', 'axios']],
  ['vendor-forms', ['react-hook-form', '@hookform', 'yup']],
]

function manualChunks(id) {
  const m = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)
  if (!m) return undefined
  const pkg = m[1]
  for (const [chunk, prefixes] of VENDOR_GROUPS) {
    if (prefixes.some((p) => (p.endsWith('-') || p.startsWith('@') && !p.includes('/') ? pkg.startsWith(p) : pkg === p))) return chunk
  }
  return undefined
}

// Proxy /api -> BE để tránh CORS (BE hiện chưa cấu hình CORS Policy).
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    process.env.ANALYZE && visualizer({ filename: process.env.ANALYZE === 'json' ? 'dist/stats.json' : 'dist/stats.html', gzipSize: true, template: process.env.ANALYZE === 'json' ? 'raw-data' : 'treemap' }),
  ].filter(Boolean),
  build: {
    rollupOptions: { output: { manualChunks } },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:5113',
        changeOrigin: true,
      },
      // Ảnh upload do BE phục vụ qua UseStaticFiles (wwwroot/uploads).
      '/uploads': {
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:5113',
        changeOrigin: true,
      },
    },
  },
})
