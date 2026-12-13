import { expect, test } from '@playwright/test'
import { mockApi, watchPageErrors } from './support/mockApi'

const ROUTES: [string, string][] = [
  ['/tableau-de-bord', 'Tableau de bord'],
  ['/preches', 'Prêches'],
  ['/publication', 'Publier'],
  ['/utilisateurs', 'Utilisateurs'],
  ['/abonnements', 'Abonnements'],
  ['/notifications', 'Notifications'],
  ['/parametres', 'Paramètres'],
]

test.describe('navigation authentifiée', () => {
  for (const [path, title] of ROUTES) {
    test(`${path} s'affiche sans erreur ni violation CSP`, async ({ page }) => {
      const errors = watchPageErrors(page)
      const api = await mockApi(page, { authenticated: true })
      await page.goto(path)
      await expect(page).toHaveURL(path)
      await expect(page.locator('header').first()).toContainText(title)
      await page.waitForLoadState('networkidle')
      expect(errors).toEqual([])
      expect(api.unhandled).toEqual([])
    })
  }

  test('la racine redirige vers le tableau de bord', async ({ page }) => {
    await mockApi(page, { authenticated: true })
    await page.goto('/')
    await expect(page).toHaveURL('/tableau-de-bord')
  })

  test('une route inconnue affiche la page 404', async ({ page }) => {
    await mockApi(page, { authenticated: true })
    await page.goto('/route-inexistante')
    await expect(page.getByText(/introuvable|404/i).first()).toBeVisible()
  })
})
