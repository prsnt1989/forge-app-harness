import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: {{frontend_port}},
    proxy: {
      // CopilotKit runtime bridge (Node process, see server/copilotkit-runtime.ts).
      '/api/copilotkit': { target: 'http://localhost:4000', changeOrigin: true },
      // Backend AG-UI / REST API.
      '/api': { target: 'http://localhost:{{backend_port}}', changeOrigin: true },
    },
  },
})
