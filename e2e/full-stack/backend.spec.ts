/*
 * E2E contre le VRAI backend. Lancé par E2E_FULL_STACK=1 (voir
 * .github/workflows/e2e-full-stack.yml). Série : une seule boîte Mailpit.
 */
import { expect, test } from '@playwright/test'
import { captureAccessToken, loginThroughUi } from './support'

test.describe.configure({ mode: 'serial' })

declare global {
  interface Window {
    __xss?: number
  }
}

test('connexion réelle (mot de passe + 2FA e-mail), rechargement, déconnexion', async ({ page, request }) => {
  await loginThroughUi(page, request)
  await page.reload()
  await expect(page).toHaveURL('/tableau-de-bord')
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect(page).toHaveURL('/connexion')
  await page.goto('/tableau-de-bord')
  await expect(page).toHaveURL('/connexion') // cookie invalidé côté serveur
})

test('cookie de refresh HttpOnly + SameSite=Strict, invisible du JavaScript', async ({ page, request, context }) => {
  await loginThroughUi(page, request)
  const refresh = (await context.cookies()).find((c) => c.name === 'mc_admin_refresh')
  expect(refresh, 'cookie mc_admin_refresh posé').toBeDefined()
  expect(refresh!.httpOnly).toBe(true)
  expect(refresh!.sameSite).toBe('Strict')
  expect(refresh!.path).toBe('/api/v1/admin/auth')
  expect(await page.evaluate(() => document.cookie)).not.toContain('mc_admin_refresh')
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
  expect(stored).not.toContain(refresh!.value)
  expect(stored.toLowerCase()).not.toMatch(/token|bearer/)
})

test('jetons forgés ou altérés refusés par l’API', async ({ page, request }) => {
  await loginThroughUi(page, request)
  const token = await captureAccessToken(page)
  const [header, payload, signature] = token.split('.')
  const flipped = signature.slice(0, -2) + (signature.endsWith('AA') ? 'BB' : 'AA')
  const forged: [string, string | null][] = [
    ['sans jeton', null],
    ['alg:none', 'eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIiwidHlwZSI6ImFkbWluIiwicm9sZSI6IlNVUEVSX0FETUlOIn0.'],
    ['signature altérée', `${header}.${payload}.${flipped}`],
    ['charge utile altérée', `${header}.${Buffer.from('{"sub":"1","type":"admin","role":"SUPER_ADMIN"}').toString('base64url')}.${signature}`],
    ['non conforme', 'pas-un-jwt'],
  ]
  for (const [label, value] of forged) {
    const res = await request.get('/api/v1/admin/users', {
      headers: value ? { Authorization: `Bearer ${value}` } : {},
    })
    expect(res.status(), label).toBe(401)
  }
  const ok = await request.get('/api/v1/admin/users', { headers: { Authorization: `Bearer ${token}` } })
  expect(ok.status()).toBe(200)
})

test('injection SQL dans la recherche : réponse normale, jamais d’erreur serveur', async ({ page, request }) => {
  await loginThroughUi(page, request)
  const token = await captureAccessToken(page)
  for (const q of ["' OR '1'='1", "'; DROP TABLE prayers;--", '1 UNION SELECT password FROM admins']) {
    for (const path of ['/api/v1/admin/prayers', '/api/v1/admin/users']) {
      const res = await request.get(path, { params: { q }, headers: { Authorization: `Bearer ${token}` } })
      expect(res.status(), `${path}?q=${q}`).toBe(200)
      const body = (await res.json()) as { content?: unknown[] }
      expect(body.content ?? []).toHaveLength(0)
    }
  }
})

test('XSS stocké : un titre malveillant enregistré en base reste inerte', async ({ page, request }) => {
  page.on('dialog', (d) => {
    throw new Error(`Dialogue inattendu : ${d.message()}`)
  })
  await loginThroughUi(page, request)
  const token = await captureAccessToken(page)
  const title = `<img src=x onerror="window.__xss=1"> e2e-${Date.now()}`
  const created = await request.post('/api/v1/admin/prayers', {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, access: 'FREE' },
  })
  expect(created.ok()).toBe(true)
  const { id } = (await created.json()) as { id: string }
  try {
    await page.goto('/preches')
    await expect(page.getByText(title, { exact: true })).toBeVisible()
    expect(await page.evaluate(() => window.__xss)).toBeUndefined()
  } finally {
    await request.delete(`/api/v1/admin/prayers/${id}`, { headers: { Authorization: `Bearer ${token}` } })
  }
})
