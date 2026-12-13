import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/*
 * Content-Security-Policy injectée dans index.html au BUILD uniquement (le
 * serveur de dev a besoin de scripts inline pour le HMR). Le backend ne pose
 * pas de CSP : c'est à l'hébergement du front de la porter. La balise <meta>
 * garantit une base même si l'hébergeur n'ajoute rien ; un en-tête HTTP reste
 * préférable en prod (lui seul permet `frame-ancestors`).
 * - script-src 'self' : aucun script inline ni distant → bloque les XSS injectés.
 * - style-src 'unsafe-inline' : FontAwesome injecte une feuille <style> à
 *   l'exécution ; les styles ne permettent pas d'exécuter du code.
 * - connect-src : l'API (même origine, ou VITE_API_BASE_URL si renseignée).
 */
function contentSecurityPolicy(apiOrigin: string): Plugin {
  const connect = ["'self'", apiOrigin].filter(Boolean).join(' ')
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    `connect-src ${connect}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
  return {
    name: 'mc-content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: 'strict-origin-when-cross-origin' }, injectTo: 'head' },
    ],
  }
}

function originOf(url: string): string {
  try {
    return url ? new URL(url).origin : ''
  } catch {
    return ''
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_API_PROXY_TARGET || 'http://localhost:8080'

  return {
    plugins: [react(), contentSecurityPolicy(originOf(env.VITE_API_BASE_URL ?? ''))],
    build: {
      // Jamais de source maps publiées : elles exposeraient le code source.
      sourcemap: false,
    },
    server: {
      // Proxy de dev : le front appelle /api/... en same-origin ; Vite relaie
      // vers le backend côté serveur. On retire l'en-tête Origin pour que le
      // backend ne traite pas la requête comme une requête CORS (ses endpoints
      // publics d'auth n'ont pas de config CORS).
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin')
            })
          },
        },
      },
    },
    // Même relais en `vite preview` : utilisé par l'e2e full-stack en CI.
    preview: {
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin')
            })
          },
        },
      },
    },
  }
})
