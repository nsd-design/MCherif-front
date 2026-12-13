/*
 * Saisie du code 2FA dans le composant `CodeInput` (une case par chiffre) :
 * le libellé « Code de vérification » désigne le groupe de cases, qui n'est
 * pas remplissable par `fill`. On tape le code au clavier depuis la première
 * case, comme un utilisateur — ce qui exerce aussi l'avance automatique.
 */
import { expect, type Page } from '@playwright/test'

export function twoFaGroup(page: Page) {
  return page.getByRole('group', { name: 'Code de vérification' })
}

export async function fillTwoFaCode(page: Page, code: string) {
  const first = page.getByLabel('Chiffre 1 sur 6')
  await expect(first).toBeVisible()
  await first.click()
  await page.keyboard.type(code)
}
