import { expect, test, type Page } from '@playwright/test'
import { mockApi, replies } from './support/mockApi'

const ID = '22222222-2222-4222-8222-222222222222'
const prayer = {
  id: ID,
  title: 'Prêche existant',
  theme: 'Foi',
  description: 'Description initiale',
  status: 'DRAFT',
  access: 'PREMIUM',
  durationSec: 600,
}

const overrides = {
  'GET /api/v1/admin/prayers/*': () => replies.ok(prayer),
  'GET /api/v1/admin/prayers/*/stats': () => replies.ok({}),
}

async function openPrayer(page: Page) {
  const api = await mockApi(page, { authenticated: true, overrides })
  await page.goto(`/preches/${ID}`)
  await expect(page.getByLabel('Titre')).toHaveValue('Prêche existant')
  return api
}

const cancelButton = (page: Page) => page.getByRole('button', { name: 'Annuler', exact: true })

test.describe('Modification d’un prêche — Annuler', () => {
  test('sans modification : retour direct à la liste', async ({ page }) => {
    await openPrayer(page)
    await cancelButton(page).click()
    await expect(page).toHaveURL('/preches')
  })

  test('modification non enregistrée : confirmation, puis abandon sans appel serveur', async ({ page }) => {
    const api = await openPrayer(page)
    await page.getByLabel('Titre').fill('Titre modifié')

    await cancelButton(page).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Abandonner les modifications ?')

    // « Continuer l’édition » referme et conserve la saisie.
    await dialog.getByRole('button', { name: 'Continuer l’édition' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByLabel('Titre')).toHaveValue('Titre modifié')

    await cancelButton(page).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Abandonner' }).click()

    await expect(page).toHaveURL('/preches')
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false)
  })

  test('changement d’accès seul : compte comme une modification', async ({ page }) => {
    await openPrayer(page)
    await page.getByRole('tab', { name: 'Gratuit' }).click()
    await cancelButton(page).click()
    await expect(page.getByRole('dialog')).toContainText('Abandonner les modifications ?')
  })
})
