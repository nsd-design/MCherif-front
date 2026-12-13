/*
 * Faux backend pour l'e2e `mocked` : intercepte /api/v1/** dans le navigateur.
 * Réponses par défaut minimales mais conformes aux formes de l'OpenAPI
 * (pages Spring pour les listes, tableaux pour revenue/activity/jobs/plans/admins).
 * Chaque test peut surcharger une route via `overrides`.
 */
import type { Page, Request, Route } from '@playwright/test'

export const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIn0.c2lnbmF0dXJlLUE'
export const ADMIN_EMAIL = 'admin@exemple.test'

export const emptyPage = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }

type Reply = { status?: number; json?: unknown; body?: string; headers?: Record<string, string> }
export type Handler = (req: Request) => Reply | Promise<Reply>

/** Clé : "METHOD /chemin" où le chemin peut contenir des segments `*`. */
export type Overrides = Record<string, Handler>

const problem = (status: number, code: string): Reply => ({
  status,
  headers: { 'content-type': 'application/problem+json' },
  body: JSON.stringify({ status, code, detail: 'detail technique à ne jamais afficher' }),
})

export const replies = {
  ok: (json: unknown = {}): Reply => ({ status: 200, json }),
  problem,
}

function defaults(authenticated: boolean): Overrides {
  return {
    'POST /api/v1/admin/auth/refresh': () =>
      authenticated ? replies.ok({ accessToken: JWT, tokenType: 'Bearer', expiresIn: 900 }) : problem(401, 'unauthorized'),
    'POST /api/v1/admin/auth/login': () => ({ status: 200, body: '' }),
    'POST /api/v1/admin/auth/verify': () => replies.ok({ accessToken: JWT, tokenType: 'Bearer', expiresIn: 900 }),
    'POST /api/v1/admin/auth/logout': () => ({ status: 200, body: '' }),
    'GET /api/v1/admin/settings/admins': () =>
      replies.ok([{ id: '1', name: 'Admin Test', email: ADMIN_EMAIL, role: 'SUPER_ADMIN' }]),
    'GET /api/v1/admin/settings/plans': () => replies.ok([]),
    'GET /api/v1/admin/settings/protection': () => replies.ok({}),
    'GET /api/v1/admin/dashboard/stats': () => replies.ok({}),
    'GET /api/v1/admin/dashboard/revenue': () => replies.ok([]),
    'GET /api/v1/admin/dashboard/activity': () => replies.ok([]),
    'GET /api/v1/admin/encoding/jobs': () => replies.ok([]),
    'GET /api/v1/admin/prayers': () => replies.ok(emptyPage),
    'GET /api/v1/admin/users': () => replies.ok(emptyPage),
    'GET /api/v1/admin/payments': () => replies.ok(emptyPage),
    'GET /api/v1/admin/subscriptions/stats': () => replies.ok({}),
    'GET /api/v1/admin/notifications': () => replies.ok(emptyPage),
  }
}

function match(pattern: string, method: string, pathname: string): boolean {
  const [m, p] = pattern.split(' ')
  if (m !== method) return false
  const a = p.split('/')
  const b = pathname.split('/')
  return a.length === b.length && a.every((seg, i) => seg === '*' || seg === b[i])
}

export interface MockApi {
  /** Toutes les requêtes API reçues, dans l'ordre. */
  calls: { method: string; url: URL; headers: Record<string, string> }[]
  /** Routes sans handler : un test qui en produit est suspect. */
  unhandled: string[]
}

export async function mockApi(
  page: Page,
  { authenticated = false, overrides = {} }: { authenticated?: boolean; overrides?: Overrides } = {},
): Promise<MockApi> {
  const table = { ...defaults(authenticated), ...overrides }
  const state: MockApi = { calls: [], unhandled: [] }

  if (authenticated) {
    // Seule donnée persistée par l'app : l'e-mail (pour retrouver le profil).
    await page.addInitScript((email) => window.localStorage.setItem('mc-admin-email', email), ADMIN_EMAIL)
  }

  // Tests hermétiques : Google Fonts (seule ressource externe) répond vide.
  // Sinon une lenteur réseau retient l'événement `load` et fait expirer goto().
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  )

  await page.route('**/api/v1/**', async (route: Route) => {
    const req = route.request()
    const url = new URL(req.url())
    state.calls.push({ method: req.method(), url, headers: req.headers() })
    // Spécifique d'abord (overrides), puis défauts.
    const key = Object.keys(table).find((k) => match(k, req.method(), url.pathname))
    if (!key) {
      state.unhandled.push(`${req.method()} ${url.pathname}`)
      await route.fulfill(problem(404, 'not-found') as Required<Pick<Reply, 'status' | 'body'>>)
      return
    }
    const reply = await table[key](req)
    await route.fulfill({
      status: reply.status ?? 200,
      headers: reply.headers,
      ...(reply.json !== undefined ? { json: reply.json } : { body: reply.body ?? '' }),
    })
  })

  return state
}

/** Collecte les violations CSP et erreurs JS non capturées de la page. */
export function watchPageErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    const text = msg.text()
    if (/Content Security Policy|Refused to/i.test(text)) errors.push(`csp: ${text}`)
  })
  return errors
}
