import { expect, test, type Page } from '@playwright/test'
import { mockApi, replies, type Overrides } from './support/mockApi'

const ID = '33333333-3333-4333-8333-333333333333'
const published = {
  id: ID,
  title: 'Prêche publié',
  theme: 'Foi',
  description: '',
  status: 'PUBLISHED',
  access: 'FREE',
  durationSec: 600,
}

/** Faux backend : /encoding renvoie READY jusqu'à l'upload, puis `afterUpload`. */
function backend(afterUpload: Overrides[string]): Overrides {
  let uploaded = false
  return {
    'GET /api/v1/admin/prayers/*': () => replies.ok(published),
    'GET /api/v1/admin/prayers/*/stats': () => replies.ok({}),
    'PATCH /api/v1/admin/prayers/*': () => replies.ok(published),
    'POST /api/v1/admin/prayers/*/audio': () => {
      uploaded = true
      return { status: 202, json: { jobId: 'job-2', state: 'UPLOADED' } }
    },
    'GET /api/v1/admin/prayers/*/encoding': (req) =>
      uploaded ? afterUpload(req) : replies.ok({ state: 'READY', progress: 100 }),
  }
}

async function openPrayer(page: Page, overrides: Overrides) {
  const api = await mockApi(page, { authenticated: true, overrides })
  await page.goto(`/preches/${ID}`)
  await expect(page.getByLabel('Titre')).toHaveValue('Prêche publié')
  return api
}

async function chooseFile(page: Page) {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'nouvel-audio.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('ID3'),
  })
  await expect(page.getByText('nouvel-audio.mp3')).toBeVisible()
}

test.describe('Modification d’un prêche — remplacer l’audio', () => {
  test('publié : PATCH puis upload, reste publié, badge piloté par /encoding', async ({ page }) => {
    const api = await openPrayer(
      page,
      backend(() => replies.ok({ state: 'TRANSCODING', progress: 25 })),
    )
    await expect(page.getByText('Nouvel audio en encodage')).toHaveCount(0)

    await chooseFile(page)
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()

    await expect(page.getByText('Le nouvel audio remplacera l’actuel')).toBeVisible()
    await expect(page.getByText('Nouvel audio en encodage')).toBeVisible()
    await expect(page.getByText('Publié', { exact: true })).toBeVisible()

    const writes = api.calls
      .filter((c) => c.url.pathname.startsWith('/api/v1/admin/prayers') && c.method !== 'GET')
      .map((c) => `${c.method} ${c.url.pathname}`)
    expect(writes).toEqual([
      `PATCH /api/v1/admin/prayers/${ID}`,
      `POST /api/v1/admin/prayers/${ID}/audio`,
    ])
  })

  test('publié : encodage du nouvel audio échoué → badge « remplacement échoué »', async ({ page }) => {
    await openPrayer(page, backend(() => replies.ok({ state: 'FAILED', progress: 0 })))
    await chooseFile(page)
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()

    await expect(page.getByText('Remplacement de l’audio échoué')).toBeVisible()
    await expect(page.getByText('Publié', { exact: true })).toBeVisible()
  })

  test('publié : échec daté par updatedAt → « échoué le 12 juin 2026 »', async ({ page }) => {
    await openPrayer(
      page,
      backend(() =>
        replies.ok({
          state: 'FAILED',
          progress: 0,
          startedAt: '2026-06-12T11:58:00Z',
          updatedAt: '2026-06-12T12:00:00Z',
        }),
      ),
    )
    await chooseFile(page)
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()

    await expect(page.getByText(/Remplacement de l’audio échoué le 12\sjuin\s2026/)).toBeVisible()
  })

  test('upload refusé (422) : métadonnées gardées, message traduit', async ({ page }) => {
    const overrides = backend(() => replies.ok({ state: 'READY', progress: 100 }))
    overrides['POST /api/v1/admin/prayers/*/audio'] = () =>
      replies.problem(422, 'audio-too-large')
    await openPrayer(page, overrides)
    await chooseFile(page)
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()

    await expect(
      page.getByText('Métadonnées enregistrées, mais l’audio n’a pas été remplacé'),
    ).toBeVisible()
    await expect(page.getByText('Fichier trop volumineux (500 Mo maximum).')).toBeVisible()
    await expect(page.getByText('detail technique à ne jamais afficher')).toHaveCount(0)
  })

  test('fichier choisi non enregistré : Annuler demande confirmation', async ({ page }) => {
    await openPrayer(page, backend(() => replies.ok({ state: 'READY', progress: 100 })))
    await chooseFile(page)
    await page.getByRole('button', { name: 'Annuler', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('Abandonner les modifications ?')
  })
})
