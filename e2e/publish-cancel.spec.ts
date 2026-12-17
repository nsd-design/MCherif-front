import { expect, test, type Page } from '@playwright/test'
import { mockApi, replies } from './support/mockApi'

const DRAFT_ID = '11111111-1111-4111-8111-111111111111'

const overrides = {
  'POST /api/v1/admin/prayers': () => replies.ok({ id: DRAFT_ID, title: 'Prêche test', status: 'DRAFT' }),
  'POST /api/v1/admin/prayers/*/audio': () => replies.ok({ prayerId: DRAFT_ID, state: 'UPLOADED' }),
  'GET /api/v1/admin/prayers/*/encoding': () => replies.ok({ state: 'TRANSCODING', progress: 25 }),
  'DELETE /api/v1/admin/prayers/*': () => ({ status: 204, body: '' }),
}

async function openNewPrayer(page: Page) {
  await page.goto('/publication')
  await page.getByLabel('Titre').fill('Prêche test')
}

async function dropAudio(page: Page) {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'preche.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('ID3'),
  })
  await expect(page.getByText('Fichier téléversé. Encodage en cours…')).toBeVisible()
}

test.describe('Nouveau prêche — Annuler', () => {
  test('sans brouillon créé : retour direct à la liste, rien n’est supprimé', async ({ page }) => {
    const api = await mockApi(page, { authenticated: true, overrides })
    await openNewPrayer(page)
    await page.getByRole('button', { name: 'Annuler', exact: true }).click()

    await expect(page).toHaveURL('/preches')
    expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false)
  })

  test('brouillon créé par le dépôt du fichier : confirmation puis suppression', async ({ page }) => {
    const api = await mockApi(page, { authenticated: true, overrides })
    await openNewPrayer(page)
    await dropAudio(page)

    await page.getByRole('button', { name: 'Annuler', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Annuler la création ?')

    // « Continuer l’édition » referme sans rien supprimer.
    await dialog.getByRole('button', { name: 'Continuer l’édition' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL('/publication')

    await page.getByRole('button', { name: 'Annuler', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Annuler la création' }).click()

    await expect(page).toHaveURL('/preches')
    const deletes = api.calls.filter((c) => c.method === 'DELETE')
    expect(deletes.map((c) => c.url.pathname)).toEqual([`/api/v1/admin/prayers/${DRAFT_ID}`])
  })

  test('brouillon enregistré volontairement : conservé, retour direct à la liste', async ({ page }) => {
    const api = await mockApi(page, { authenticated: true, overrides })
    await openNewPrayer(page)
    await page.getByRole('button', { name: 'Enregistrer en brouillon' }).click()
    await expect(page.getByText('Brouillon enregistré.')).toBeVisible()

    await page.getByRole('button', { name: 'Annuler', exact: true }).click()

    await expect(page).toHaveURL('/preches')
    expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false)
  })
})
