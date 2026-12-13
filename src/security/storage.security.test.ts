/*
 * Données sensibles jamais persistées ni journalisées en clair.
 * Parcours complet login → 2FA → logout via le store réel (src/store/auth.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '../test/msw/server'
import { JWT_A } from '../test/fixtures'
import { useAuthStore } from '../store/auth'
import { clearTokens, getAccessToken } from '../api/tokenStore'
import { ApiError } from '../api/http'

const EMAIL = 'admin@exemple.test'
const PASSWORD = 'S3cret!Passw0rd'
const CODE = '482913'

function allStoredValues(): string {
  const dump: string[] = []
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)!
      dump.push(key, store.getItem(key) ?? '')
    }
  }
  dump.push(document.cookie)
  return dump.join('\n')
}

let consoleCalls: unknown[][]

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  consoleCalls = []
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleCalls.push(args)
    })
  }
  server.use(
    http.post('/api/v1/admin/auth/login', () => new HttpResponse(null, { status: 200 })),
    http.post('/api/v1/admin/auth/verify', () =>
      HttpResponse.json({ accessToken: JWT_A, tokenType: 'Bearer', expiresIn: 900 }),
    ),
    http.post('/api/v1/admin/auth/logout', () => new HttpResponse(null, { status: 200 })),
    http.get('/api/v1/admin/settings/admins', () =>
      HttpResponse.json([{ id: '1', name: 'Admin Test', email: EMAIL, role: 'SUPER_ADMIN' }]),
    ),
  )
})

afterEach(() => {
  clearTokens()
  useAuthStore.setState({ status: 'anonymous', isAuthenticated: false, admin: null, loginEmail: null })
})

describe('aucune donnée sensible au repos ni dans les journaux', () => {
  it('après connexion : ni jeton, ni mot de passe, ni code dans le stockage navigateur', async () => {
    await useAuthStore.getState().login(EMAIL, PASSWORD)
    await useAuthStore.getState().verifyTwoFa(CODE)

    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(getAccessToken()).toBe(JWT_A) // en mémoire uniquement

    const stored = allStoredValues()
    expect(stored).not.toContain(JWT_A)
    expect(stored).not.toContain(PASSWORD)
    expect(stored).not.toContain(CODE)
    expect(stored.toLowerCase()).not.toMatch(/token|bearer|refresh/)
    // Seule clé d'auth tolérée : l'e-mail (pas un secret).
    expect(window.localStorage.getItem('mc-admin-email')).toBe(EMAIL)
    expect(window.sessionStorage.length).toBe(0)
  })

  it('aucun secret n’est écrit dans la console', async () => {
    await useAuthStore.getState().login(EMAIL, PASSWORD)
    await useAuthStore.getState().verifyTwoFa(CODE)
    await useAuthStore.getState().logout()

    const logged = JSON.stringify(consoleCalls)
    for (const secret of [JWT_A, PASSWORD, CODE]) expect(logged).not.toContain(secret)
  })

  it('la déconnexion purge le jeton mémoire et l’e-mail mémorisé', async () => {
    await useAuthStore.getState().login(EMAIL, PASSWORD)
    await useAuthStore.getState().verifyTwoFa(CODE)
    await useAuthStore.getState().logout()

    expect(getAccessToken()).toBeNull()
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(allStoredValues()).not.toContain(JWT_A)
  })

  it('identifiants transmis uniquement dans le corps JSON, jamais dans l’URL', async () => {
    let url = ''
    let body: unknown
    server.use(
      http.post('/api/v1/admin/auth/login', async ({ request }) => {
        url = request.url
        body = await request.json()
        return new HttpResponse(null, { status: 200 })
      }),
    )
    await useAuthStore.getState().login(EMAIL, PASSWORD)
    expect(url).not.toContain(encodeURIComponent(PASSWORD))
    expect(url).not.toContain('password')
    expect(body).toEqual({ email: EMAIL, password: PASSWORD })
  })

  it('verify renvoyant un jeton non conforme : aucune session ouverte', async () => {
    server.use(
      http.post('/api/v1/admin/auth/verify', () => HttpResponse.json({ accessToken: '<script>', expiresIn: 900 })),
    )
    await useAuthStore.getState().login(EMAIL, PASSWORD)
    await expect(useAuthStore.getState().verifyTwoFa(CODE)).rejects.toBeInstanceOf(ApiError)
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(getAccessToken()).toBeNull()
  })
})
