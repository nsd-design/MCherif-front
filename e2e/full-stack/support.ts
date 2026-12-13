/*
 * Outils de l'e2e full-stack : vrai backend (profil dev, admin seedé) derrière
 * le proxy de `vite preview`, code 2FA lu dans Mailpit.
 * Recette alignée sur le job « Parcours e2e » du repo backend.
 */
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { fillTwoFaCode, twoFaGroup } from '../support/twoFa'

export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@mohamedcherif.com'
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'ChangeMe!2026'
const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025'

export async function clearMailbox(request: APIRequestContext) {
  await request.delete(`${MAILPIT}/api/v1/messages`)
}

/** Attend l'e-mail 2FA et en extrait le premier bloc de 6 chiffres. */
export async function readTwoFaCode(request: APIRequestContext): Promise<string> {
  let code = ''
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT}/api/v1/search?query=to:${encodeURIComponent(ADMIN_EMAIL)}`)
        const messages = ((await search.json()) as { messages?: { ID: string }[] }).messages ?? []
        if (!messages.length) return ''
        const message = await request.get(`${MAILPIT}/api/v1/message/${messages[0].ID}`)
        code = /\b(\d{6})\b/.exec(((await message.json()) as { Text: string }).Text)?.[1] ?? ''
        return code
      },
      { timeout: 20_000, message: 'e-mail 2FA reçu dans Mailpit' },
    )
    .toMatch(/^\d{6}$/)
  return code
}

/** Connexion complète par l'interface. Les tests full-stack tournent en série (une boîte Mailpit). */
export async function loginThroughUi(page: Page, request: APIRequestContext) {
  await clearMailbox(request)
  await page.goto('/connexion')
  await page.getByLabel('Adresse e-mail').fill(ADMIN_EMAIL)
  await page.getByLabel('Mot de passe', { exact: true }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(twoFaGroup(page)).toBeVisible()
  await fillTwoFaCode(page, await readTwoFaCode(request))
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page).toHaveURL('/tableau-de-bord')
}

/** Récupère l'access token en mémoire en interceptant une requête authentifiée. */
export async function captureAccessToken(page: Page, path = '/preches'): Promise<string> {
  const req = page.waitForRequest((r) => r.url().includes('/api/v1/admin/') && !!r.headers().authorization)
  await page.goto(path)
  return (await req).headers().authorization.replace(/^Bearer /, '')
}
