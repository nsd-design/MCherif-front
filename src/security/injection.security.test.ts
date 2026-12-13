/*
 * Injection (SQL, paramètres, chemin) côté client.
 * Le front ne construit aucune requête SQL : sa responsabilité est de
 * transmettre les saisies INTACTES et ENCODÉES, sans qu'une valeur puisse
 * fabriquer un paramètre supplémentaire ou sortir de son segment de chemin.
 * La neutralisation SQL elle-même relève du backend (requêtes paramétrées).
 */
import { describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '../test/msw/server'
import { SQLI_PAYLOADS, emptyPage } from '../test/fixtures'
import { api, unwrap } from '../api/http'

describe('injection dans la query string', () => {
  it.each(SQLI_PAYLOADS)('transmet la recherche « %s » telle quelle dans q', async (payload) => {
    let received: URL | null = null
    server.use(
      http.get('/api/v1/admin/prayers', ({ request }) => {
        received = new URL(request.url)
        return HttpResponse.json(emptyPage)
      }),
    )
    unwrap(await api.GET('/api/v1/admin/prayers', { params: { query: { q: payload, pageable: {} } } }))
    expect(received!.searchParams.get('q')).toBe(payload)
    expect(received!.searchParams.getAll('q')).toHaveLength(1)
  })

  it('une valeur ne peut pas fabriquer de paramètre supplémentaire (&, =, #)', async () => {
    let received: URL | null = null
    server.use(
      http.get('/api/v1/admin/prayers', ({ request }) => {
        received = new URL(request.url)
        return HttpResponse.json(emptyPage)
      }),
    )
    const payload = 'x&status=PUBLISHED&size=100000#frag'
    unwrap(await api.GET('/api/v1/admin/prayers', { params: { query: { q: payload, pageable: {} } } }))
    expect(received!.searchParams.get('q')).toBe(payload)
    expect(received!.searchParams.get('status')).toBeNull()
    expect(received!.searchParams.get('size')).toBeNull()
  })
})

describe('injection dans un paramètre de chemin', () => {
  it.each([
    ['traversée', '1/../../users'],
    ['requête cachée', '1?role=SUPER_ADMIN'],
    ['SQL', "1' OR '1'='1"],
  ])('%s : reste confiné à son segment', async (_label, id) => {
    let pathname = ''
    server.use(
      http.get('/api/v1/admin/prayers/:id', ({ request, params }) => {
        pathname = new URL(request.url).pathname
        return HttpResponse.json({ id: params.id })
      }),
    )
    const data = unwrap(await api.GET('/api/v1/admin/prayers/{id}', { params: { path: { id } } }))
    expect(pathname.startsWith('/api/v1/admin/prayers/')).toBe(true)
    expect(pathname.split('/')).toHaveLength(6) // ['', api, v1, admin, prayers, <id>]
    expect(data).toEqual({ id })
  })
})

describe('injection dans un corps JSON', () => {
  it.each(SQLI_PAYLOADS)('sérialise « %s » comme une simple chaîne', async (payload) => {
    let body: unknown
    server.use(
      http.post('/api/v1/admin/auth/login', async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 200 })
      }),
    )
    await api.POST('/api/v1/admin/auth/login', { body: { email: payload, password: payload } })
    expect(body).toEqual({ email: payload, password: payload })
  })
})
