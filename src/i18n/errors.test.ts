import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/http'
import { errorMessage, errorMessageFor } from './errors'

const problem = (status: number, code: string) =>
  new ApiError({ status, code, detail: 'Unpublish the prayer before deleting it.' })

describe('errorMessage — cycle de vie d’un prêche', () => {
  it('traduit le 409 prayer-published (suppression d’un prêche publié)', () => {
    expect(errorMessage(problem(409, 'prayer-published'))).toBe(
      'Dépubliez le prêche avant de le supprimer.',
    )
  })

  it('traduit le 422 prayer-not-published (re-notification)', () => {
    expect(errorMessage(problem(422, 'prayer-not-published'))).toBe(
      'Seul un prêche publié peut être notifié à nouveau.',
    )
  })

  it('n’affiche jamais le detail technique, même pour un code inconnu', () => {
    const message = errorMessage(problem(409, 'code-inconnu'))
    expect(message).toBe('Une erreur est survenue. Réessayez.')
    expect(message).not.toContain('Unpublish')
  })

  it('une surcharge contextuelle reste prioritaire', () => {
    expect(errorMessageFor(problem(409, 'prayer-published'), { 'prayer-published': 'Autre' })).toBe(
      'Autre',
    )
  })
})
