import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** A strict content security policy in the built page: only our own scripts run, and only our API is called. */
const contentSecurityPolicy = (apiBase: string): Plugin => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml() {
    const api = /^https?:\/\//.test(apiBase) ? ` ${new URL(apiBase).origin}` : ''
    const policy = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      `connect-src 'self'${api}`,
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join('; ')
    return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    base: './',
    plugins: [react(), contentSecurityPolicy(env.VITE_API_BASE_URL || '')],
    // Fonts stay separate files: the policy above does not allow fonts embedded in the stylesheet.
    build: { assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? false : undefined) },
    server: { port: 5173, proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true } } },
    preview: { port: 4173, proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true } } },
  }
})
