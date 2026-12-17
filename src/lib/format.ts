/*
 * Formatage FR : montants GNF (espace insécable), dates en toutes lettres,
 * durées. Toute donnée affichée passe par ces helpers.
 */
import type { MetricValue } from '../api/types'

const NBSP = ' ' // espace insécable (séparateur de milliers, avant l'unité)

const MONTHS_FULL = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
]

const MONTHS_SHORT = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
]

/** 100000 -> "100 000 GNF" (espace insécable comme séparateur de milliers). */
export function formatGnf(amount: number): string {
  return `${formatNumber(amount)}${NBSP}GNF`
}

/** 4812 -> "4 812" (tout séparateur d'espace normalisé en insécable). */
export function formatNumber(value: number): string {
  return value.toLocaleString('fr-FR').replace(/\s/g, NBSP)
}

function toDate(input: string | Date): Date {
  return input instanceof Date ? input : new Date(input)
}

/** ISO -> "12 juin 2026". */
export function formatDateFr(input: string | Date): string {
  const d = toDate(input)
  return `${d.getDate()} ${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`
}

/** ISO -> "12 juin 2026" en version abrégée avec espaces insécables. */
export function formatDateShort(input: string | Date): string {
  const d = toDate(input)
  return `${d.getDate()}${NBSP}${MONTHS_SHORT[d.getMonth()]}${NBSP}${d.getFullYear()}`
}

/** Secondes -> "58 min" / "1 h 12". */
export function formatDuration(totalSeconds: number): string {
  const totalMinutes = Math.round(totalSeconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}${NBSP}min`
  return `${hours}${NBSP}h${NBSP}${minutes.toString().padStart(2, '0')}`
}

/**
 * Position de lecture façon lecteur audio : `0:07`, `12:05`, `1:02:03`.
 * Valeurs non finies (durée inconnue d'un flux en cours de chargement) → `0:00`.
 */
export function formatClock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = (safe % 60).toString().padStart(2, '0')
  if (hours === 0) return `${minutes}:${seconds}`
  return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds}`
}

/**
 * Durée d'un prêche. Le backend renvoie 0 tant que la durée est inconnue
 * (ffprobe indisponible à l'upload, audio pas encore envoyé) : « — » plutôt
 * qu'un « 0 min » trompeur.
 */
export function formatPrayerDuration(totalSeconds: number | null | undefined): string {
  return totalSeconds && totalSeconds > 0 ? formatDuration(totalSeconds) : '—'
}

/** "2026-07" -> "juil. 2026" (abrégé, pour l'axe du graphique). */
export function formatMonth(isoMonth: string): string {
  const [year, month] = isoMonth.split('-')
  const idx = Number(month) - 1
  if (Number.isNaN(idx) || idx < 0 || idx > 11) return isoMonth
  return `${MONTHS_SHORT[idx]} ${year}`
}

/** Signe FR d'une variation numérique : 312 -> "+312", -5 -> "−5". */
export function formatSignedNumber(value: number): string {
  if (value > 0) return `+${formatNumber(value)}`
  if (value < 0) return `−${formatNumber(Math.abs(value))}`
  return formatNumber(value)
}

/*
 * Variation affichée sous un StatCard, composée à partir du code serveur
 * `changeKind` (le backend ne renvoie plus de libellé) :
 * - THIS_MONTH : nouveaux éléments du mois → "+42 ce mois"
 * - MONTH_OVER_MONTH : écart avec le mois précédent → "+5 000 vs mois dernier"
 * - PERCENTAGE : variation en points d'un taux → "+3 pts" (rien si nulle)
 */
export function changeText(m?: MetricValue): string {
  if (m?.change == null || !m.changeKind) return ''
  const signed = formatSignedNumber(m.change)
  switch (m.changeKind) {
    case 'THIS_MONTH':
      return `${signed}${NBSP}ce mois`
    case 'MONTH_OVER_MONTH':
      return `${signed}${NBSP}vs mois dernier`
    case 'PERCENTAGE':
      return m.change === 0 ? '' : `${signed}${NBSP}pts`
    default:
      return ''
  }
}
