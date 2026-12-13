import { expect, test } from '@playwright/test'
import { ADMIN_EMAIL, mockApi, replies } from './support/mockApi'

async function fillCredentials(page: import('@playwright/test').Page) {
  await page.getByLabel('Adresse e-mail').fill(ADMIN_EMAIL)
  await page.getByLabel('Mot de passe', { exact: true }).fill('S3cret!Passw0rd')
  await page.getByRole('button', { name: 'Se connecter' }).click()
}

test.describe('connexion', () => {
  test('non authentifié : une route protégée renvoie vers /connexion', async ({ page }) => {
    await mockApi(page)
    await page.goto('/utilisateurs')
    await expect(page).toHaveURL('/connexion')
  })

  test('mot de passe puis code 2FA → retour à la page demandée', async ({ page }) => {
    await mockApi(page)
    await page.goto('/abonnements')
    await expect(page).toHaveURL('/connexion')

    await fillCredentials(page)
    await expect(page.getByText('Vérification en deux étapes')).toBeVisible()
    await page.getByLabel('Code de vérification').fill('123456')
    await page.getByRole('button', { name: 'Vérifier' }).click()

    await expect(page).toHaveURL('/abonnements')
    await expect(page.locator('header').first()).toContainText('Abonnements')
  })

  test('identifiants refusés : message générique, sans désigner le champ fautif', async ({ page }) => {
    await mockApi(page, {
      overrides: { 'POST /api/v1/admin/auth/login': () => replies.problem(401, 'invalid-credentials') },
    })
    await page.goto('/connexion')
    await fillCredentials(page)
    await expect(page.getByText(/identifiants invalides|incorrect/i)).toBeVisible()
    await expect(page.getByText('detail technique à ne jamais afficher')).toHaveCount(0)
    await expect(page).toHaveURL('/connexion')
  })

  test('code 2FA invalide : reste sur la saisie du code', async ({ page }) => {
    await mockApi(page, {
      overrides: { 'POST /api/v1/admin/auth/verify': () => replies.problem(401, 'invalid-code') },
    })
    await page.goto('/connexion')
    await fillCredentials(page)
    await page.getByLabel('Code de vérification').fill('000000')
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page.getByText(/code invalide|incorrect|expiré/i)).toBeVisible()
    await expect(page.getByLabel('Code de vérification')).toBeVisible()
  })

  test('la session survit au rechargement (cookie de refresh)', async ({ page }) => {
    await mockApi(page, { authenticated: true })
    await page.goto('/preches')
    await page.reload()
    await expect(page).toHaveURL('/preches')
  })
})
