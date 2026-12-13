/*
 * Demandes de lecture d'un prêche pour le lecteur global : une seule source de
 * vérité pour les clés (un même prêche/variante = même piste partout) et les
 * règles de disponibilité.
 */
import { fetchPreviewAudio, fetchSourceAudio } from '../api/prayers'
import type { EncodingState, PrayerStatus } from '../api/types'
import type { PlaybackRequest } from '../store/player'

export function sourcePlayback(id: string, title?: string): PlaybackRequest {
  return {
    key: `source:${id}`,
    title: title || 'Sans titre',
    variant: 'source',
    load: () => fetchSourceAudio(id),
  }
}

export function processedPlayback(id: string, title?: string): PlaybackRequest {
  return {
    key: `processed:${id}`,
    title: title || 'Sans titre',
    variant: 'processed',
    load: () => fetchPreviewAudio(id),
  }
}

/*
 * Disponibilité : le statut ne dit pas si un audio existe (un prêche encodé
 * mais non publié, ou dépublié, est en `DRAFT`). On ne désactive donc que ce
 * qui est certain ; pour le reste, le serveur tranche (404 `audio-missing`,
 * 409 `audio-not-ready`, traduits en toast par le lecteur).
 */

/** La version chiffrée ne peut pas exister pendant un encodage ou après un échec. */
export function processedUnavailable(status?: PrayerStatus, encoding?: EncodingState): boolean {
  if (encoding) return encoding !== 'READY'
  return status === 'ENCODING' || status === 'FAILED'
}

/** Lecture par défaut d'une ligne : version diffusée si publiée, sinon l'original. */
export function defaultPlayback(id: string, title: string | undefined, status?: PrayerStatus) {
  return status === 'PUBLISHED' ? processedPlayback(id, title) : sourcePlayback(id, title)
}
