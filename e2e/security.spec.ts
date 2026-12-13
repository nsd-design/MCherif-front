/*
 * Sécurité de bout en bout sur le build de production.
 * Complète src/security/*.security.test.ts (unitaire) par le comportement réel
 * du navigateur : CSP, stockage, cookies, redirections, rendu.
 */
import { expect, test, type Page } from '@playwright/test'
import { JWT, mockApi, replies, watchPageErrors } from './support/mockApi'
import { fillTwoFaCode } from './support/twoFa'

declare global {
  interface Window {
    __xss?: number
    __csp?: number
  }
}

const XSS = [
  '<img src=x onerror="window.__xss=1">',
  '<script>window.__xss=1</script>',
  '<svg/onload=window.__xss=1>',
  '"><iframe src="javascript:window.__xss=1"></iframe>',
]

/** Échoue si la moindre boîte de dialogue (alert/confirm) est déclenchée. */
function failOnDialog(page: Page) {
  page.on('dialog', async (d) => {
    await d.dismiss()
    throw new Error(`Dialogue inattendu : ${d.message()}`)
  })
}

test.describe('XSS', () => {
  test('XSS stocké : titres de prêches malveillants rendus en texte', async ({ page }) => {
    failOnDialog(page)
    await mockApi(page, {
      authenticated: true,
      overrides: {
        'GET /api/v1/admin/prayers': () =>
          replies.ok({
            content: XSS.map((title, i) => ({ id: `p${i}`, title, status: 'PUBLISHED', access: 'FREE' })),
            page: 0,
            size: 20,
            totalElements: XSS.length,
            totalPages: 1,
          }),
      },
    })
    await page.goto('/preches')
    for (const payload of XSS) await expect(page.getByText(payload, { exact: true })).toBeVisible()
    expect(await page.evaluate(() => window.__xss)).toBeUndefined()
    await expect(page.locator('main img[src="x"], main iframe, #root script')).toHaveCount(0)
  })

  test('XSS réfléchi via l’URL : rien n’est exécuté', async ({ page }) => {
    failOnDialog(page)
    await mockApi(page, { authenticated: true })
    await page.goto(`/preches?q=${encodeURIComponent(XSS[1])}#${encodeURIComponent(XSS[0])}`)
    await page.goto(`/${encodeURIComponent(XSS[0])}`)
    await page.waitForLoadState('networkidle')
    expect(await page.evaluate(() => window.__xss)).toBeUndefined()
  })

  test('la CSP est présente et bloque un script inline injecté', async ({ page }) => {
    await mockApi(page)
    await page.goto('/connexion')
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/)

    const errors = watchPageErrors(page)
    await page.evaluate(() => {
      const s = document.createElement('script')
      s.textContent = 'window.__csp = 1'
      document.body.appendChild(s)
    })
    expect(await page.evaluate(() => window.__csp)).toBeUndefined()
    await expect.poll(() => errors.some((e) => e.startsWith('csp:'))).toBe(true)
  })
})

test.describe('jetons et données au repos', () => {
  test('après connexion : aucun jeton dans le stockage ni dans un cookie lisible', async ({ page, context }) => {
    await mockApi(page)
    await page.goto('/connexion')
    await page.getByLabel('Adresse e-mail').fill('admin@exemple.test')
    await page.getByLabel('Mot de passe', { exact: true }).fill('S3cret!Passw0rd')
    await page.getByRole('button', { name: 'Se connecter' }).click()
    await fillTwoFaCode(page, '123456')
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page).toHaveURL('/tableau-de-bord')

    const dump = await page.evaluate(() =>
      JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie }),
    )
    expect(dump).not.toContain(JWT)
    expect(dump).not.toContain('S3cret!Passw0rd')
    expect(dump).not.toContain('123456')
    expect(dump.toLowerCase()).not.toMatch(/token|bearer/)
    for (const c of await context.cookies()) expect(c.value).not.toContain(JWT)
  })

  test('les appels API portent le jeton en en-tête, jamais dans l’URL', async ({ page }) => {
    const api = await mockApi(page, { authenticated: true })
    await page.goto('/tableau-de-bord')
    await page.waitForLoadState('networkidle')
    const authed = api.calls.filter((c) => !c.url.pathname.includes('/auth/'))
    expect(authed.length).toBeGreaterThan(0)
    for (const c of authed) {
      expect(c.headers.authorization).toBe(`Bearer ${JWT}`)
      expect(c.url.href).not.toContain(JWT)
    }
  })
})

test.describe('session expirée et jeton non conforme', () => {
  test('refresh expiré au démarrage → /connexion', async ({ page }) => {
    await mockApi(page) // refresh → 401
    await page.goto('/parametres')
    await expect(page).toHaveURL('/connexion')
  })

  test('jeton expiré en cours de session, refresh refusé → purge et /connexion', async ({ page }) => {
    let refreshes = 0
    await mockApi(page, {
      authenticated: true,
      overrides: {
        'POST /api/v1/admin/auth/refresh': () =>
          ++refreshes === 1
            ? replies.ok({ accessToken: JWT, expiresIn: 900 })
            : replies.problem(401, 'unauthorized'),
        'GET /api/v1/admin/users': () => replies.problem(401, 'unauthorized'),
      },
    })
    await page.goto('/utilisateurs')
    await expect(page).toHaveURL('/connexion')
    expect(await page.evaluate(() => localStorage.getItem('mc-admin-email'))).toBeNull()
    expect(refreshes).toBe(2) // démarrage + une seule tentative, pas de boucle
  })

  for (const [label, body] of [
    ['corps vide', {}],
    ['jeton opaque', { accessToken: 'pas-un-jwt', expiresIn: 900 }],
    ['injection d’en-tête', { accessToken: `${JWT}\r\nX-Evil: 1`, expiresIn: 900 }],
  ] as const) {
    test(`refresh renvoyant un jeton non conforme (${label}) → pas de session`, async ({ page }) => {
      await mockApi(page, {
        overrides: { 'POST /api/v1/admin/auth/refresh': () => replies.ok(body) },
      })
      await page.goto('/tableau-de-bord')
      await expect(page).toHaveURL('/connexion')
    })
  }

  test('403 serveur : l’interface ne contourne pas le refus', async ({ page }) => {
    await mockApi(page, {
      authenticated: true,
      overrides: { 'GET /api/v1/admin/users': () => replies.problem(403, 'forbidden') },
    })
    await page.goto('/utilisateurs')
    await expect(page.getByText(/droits|accès refusé/i).first()).toBeVisible()
    await expect(page.getByText('detail technique à ne jamais afficher')).toHaveCount(0)
  })
})

test.describe('injection', () => {
  test('une recherche SQL malveillante part encodée dans q, sans paramètre parasite', async ({ page }) => {
    const api = await mockApi(page, { authenticated: true })
    await page.goto('/preches')
    const payload = "' OR '1'='1'; DROP TABLE prayers;-- &status=PUBLISHED"
    await page.getByPlaceholder('Rechercher un titre, un thème…').fill(payload)
    await expect
      .poll(() => api.calls.find((c) => c.url.pathname === '/api/v1/admin/prayers' && c.url.searchParams.get('q')))
      .toBeTruthy()
    const call = api.calls.findLast((c) => c.url.searchParams.get('q'))!
    expect(call.url.searchParams.get('q')).toBe(payload.trim())
    expect(call.url.searchParams.get('status')).toBeNull()
    await expect(page.locator('header').first()).toContainText('Prêches') // pas de plantage
  })
})
