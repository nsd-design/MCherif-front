import { describe, expect, it } from 'vitest'
import { changeText, formatClock, formatPrayerDuration } from './format'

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

describe('changeText', () => {
  const NBSP = '\u00a0'
  it('compose le libellé à partir de changeKind', () => {
    expect(changeText({ value: 312, change: 42, changeKind: 'THIS_MONTH' })).toBe(`+42${NBSP}ce mois`)
    expect(changeText({ value: 1, change: -5, changeKind: 'MONTH_OVER_MONTH' })).toBe(
      `−5${NBSP}vs mois dernier`,
    )
    expect(changeText({ value: 80, change: 3, changeKind: 'PERCENTAGE' })).toBe(`+3${NBSP}pts`)
  })

  it('n’affiche rien sans variation exploitable', () => {
    expect(changeText(undefined)).toBe('')
    expect(changeText({ value: 80, change: 0, changeKind: 'PERCENTAGE' })).toBe('')
    expect(changeText({ value: 80, changeKind: 'THIS_MONTH' })).toBe('')
  })
})

describe('formatPrayerDuration', () => {
  it('formate une durée connue avec espaces insécables', () => {
    expect(formatPrayerDuration(600)).toBe('10\u00a0min')
    expect(formatPrayerDuration(4320)).toBe('1\u00a0h\u00a012')
  })

  it('affiche « — » pour une durée inconnue (0 côté backend) ou absente', () => {
    expect(formatPrayerDuration(0)).toBe('—')
    expect(formatPrayerDuration(undefined)).toBe('—')
    expect(formatPrayerDuration(null)).toBe('—')
  })
})
