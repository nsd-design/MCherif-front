import { describe, expect, it } from 'vitest'
import { formatClock } from './format'

describe('formatClock', () => {
  it('formate minutes et secondes', () => {
    expect(formatClock(7)).toBe('0:07')
    expect(formatClock(725.9)).toBe('12:05')
  })

  it('ajoute les heures au-delà de 60 minutes', () => {
    expect(formatClock(3723)).toBe('1:02:03')
  })

  it('replie sur 0:00 pour une durée inconnue', () => {
    expect(formatClock(Number.NaN)).toBe('0:00')
    expect(formatClock(Number.POSITIVE_INFINITY)).toBe('0:00')
    expect(formatClock(-3)).toBe('0:00')
  })
})
