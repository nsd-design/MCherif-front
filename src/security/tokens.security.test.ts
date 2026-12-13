/*
 * Sécurité des jetons : expiration, jeton non conforme, absence de fuite.
 * Cible : src/api/tokenStore.ts + src/api/http.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '../test/msw/server'
import { JWT_A, JWT_B } from '../test/fixtures'
import { api, restoreSession, setSessionExpiredHandler, unwrap } from '../api/http'
import {
  clearTokens,
  getAccessToken,
  hasSession,
  isAccessExpired,
  isWellFormedToken,
  setTokens,
} from '../api/tokenStore'

afterEach(() => {
  clearTokens()
  setSessionExpiredHandler(() => {})
  vi.useRealTimers()
})

/** Enregistre l'en-tête Authorization de chaque appel à /dashboard/stats. */
function captureAuthHeaders(status = 200) {
  const seen: (string | null)[] = []
  server.use(
    http.get('/api/v1/admin/dashboard/stats', ({ request }) => {
      seen.push(request.headers.get('authorization'))
      return status === 200
        ? HttpResponse.json({})
        : HttpResponse.json({ status, code: 'unauthorized' }, { status })
    }),
  )
  return seen
}

describe('jeton non conforme', () => {
  it.each([
    ['vide', ''],
    ['absent', undefined],
    ['opaque (pas un JWT)', 'abc123'],
    ['deux segments', 'aaa.bbb'],
    ['injection CR/LF', `${JWT_A}\r\nX-Evil: 1`],
    ['espaces', 'aaa. bbb.ccc'],
    ['« null » littéral', 'null'],
    ['trop long', `a.${'b'.repeat(9000)}.c`],
  ])('refuse un access token %s', (_label, token) => {
    expect(isWellFormedToken(token)).toBe(false)
    expect(setTokens({ accessToken: token, expiresIn: 900 })).toBe(false)
    expect(getAccessToken()).toBeNull()
    expect(hasSession()).toBe(false)
  })

  it('accepte un JWT compact', () => {
    expect(setTokens({ accessToken: JWT_A, expiresIn: 900 })).toBe(true)
    expect(getAccessToken()).toBe(JWT_A)
  })

  it('un refresh 200 sans accessToken vaut échec (pas de session fantôme)', async () => {
    server.use(http.post('/api/v1/admin/auth/refresh', () => HttpResponse.json({})))
    expect(await restoreSession()).toBe(false)
    expect(hasSession()).toBe(false)
  })

  it('un refresh 200 au corps illisible vaut échec', async () => {
    server.use(
      http.post('/api/v1/admin/auth/refresh', () => new HttpResponse('<html>proxy</html>', { status: 200 })),
    )
    expect(await restoreSession()).toBe(false)
    expect(hasSession()).toBe(false)
  })

  it("n'envoie jamais « Bearer null/undefined » après un refresh non conforme", async () => {
    server.use(
      http.post('/api/v1/admin/auth/refresh', () => HttpResponse.json({ accessToken: 'pas-un-jwt' })),
    )
    const seen = captureAuthHeaders(401)
    let expired = 0
    setSessionExpiredHandler(() => expired++)

    const result = await api.GET('/api/v1/admin/dashboard/stats')
    expect(() => unwrap(result)).toThrow()
    expect(seen).toEqual([null]) // un seul envoi, sans en-tête, pas de rejeu
    expect(expired).toBe(1)
  })
})

describe('jeton expiré', () => {
  it('détecte l’expiration à partir de expiresIn', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'))
    setTokens({ accessToken: JWT_A, expiresIn: 900 }) // 15 min, TTL backend
    expect(isAccessExpired()).toBe(false)
    vi.setSystemTime(new Date('2026-12-13T10:15:00Z'))
    expect(isAccessExpired()).toBe(true)
  })

  it('rafraîchit AVANT l’envoi quand l’access est déjà périmé (jamais de jeton expiré sur le réseau)', async () => {
    setTokens({ accessToken: JWT_A, expiresIn: 1 })
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_000)
    let refreshCalls = 0
    server.use(
      http.post('/api/v1/admin/auth/refresh', () => {
        refreshCalls++
        return HttpResponse.json({ accessToken: JWT_B, expiresIn: 900 })
      }),
    )
    const seen = captureAuthHeaders()

    unwrap(await api.GET('/api/v1/admin/dashboard/stats'))
    expect(refreshCalls).toBe(1)
    expect(seen).toEqual([`Bearer ${JWT_B}`])
  })

  it('401 serveur (jeton révoqué/expiré) : rejoue une seule fois avec le NOUVEAU jeton', async () => {
    setTokens({ accessToken: JWT_A, expiresIn: 900 })
    server.use(
      http.post('/api/v1/admin/auth/refresh', () => HttpResponse.json({ accessToken: JWT_B, expiresIn: 900 })),
    )
    const seen: (string | null)[] = []
    server.use(
      http.get('/api/v1/admin/dashboard/stats', ({ request }) => {
        const auth = request.headers.get('authorization')
        seen.push(auth)
        return auth === `Bearer ${JWT_B}`
          ? HttpResponse.json({})
          : HttpResponse.json({ status: 401, code: 'unauthorized' }, { status: 401 })
      }),
    )

    unwrap(await api.GET('/api/v1/admin/dashboard/stats'))
    expect(seen).toEqual([`Bearer ${JWT_A}`, `Bearer ${JWT_B}`])
  })

  it('refresh expiré (cookie 12 h dépassé) : purge et signale la session expirée, sans boucle', async () => {
    setTokens({ accessToken: JWT_A, expiresIn: 900 })
    let refreshCalls = 0
    server.use(
      http.post('/api/v1/admin/auth/refresh', () => {
        refreshCalls++
        return HttpResponse.json({ status: 401, code: 'unauthorized' }, { status: 401 })
      }),
    )
    const seen = captureAuthHeaders(401)
    let expired = 0
    setSessionExpiredHandler(() => expired++)

    const result = await api.GET('/api/v1/admin/dashboard/stats')
    expect(() => unwrap(result)).toThrow()
    expect(refreshCalls).toBe(1)
    expect(seen).toHaveLength(1)
    expect(expired).toBe(1)
    expect(getAccessToken()).toBeNull()

    // Les requêtes suivantes partent sans aucun jeton résiduel.
    await api.GET('/api/v1/admin/dashboard/stats')
    expect(seen[1]).toBeNull()
  })
})

describe('transport du refresh', () => {
  it('le refresh part en cookie (credentials: include) et sans corps', async () => {
    let credentials: RequestCredentials | undefined
    let body = 'unset'
    server.use(
      http.post('/api/v1/admin/auth/refresh', async ({ request }) => {
        credentials = request.credentials
        body = await request.text()
        return HttpResponse.json({ accessToken: JWT_A, expiresIn: 900 })
      }),
    )
    await restoreSession()
    expect(credentials).toBe('include')
    expect(body).toBe('')
  })
})
