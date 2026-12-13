/*
 * Lecteur audio global (Zustand) : une seule écoute à la fois dans tout le
 * back-office. Les pages ne manipulent jamais d'élément <audio> : elles
 * déclarent une demande de lecture, la barre `AudioPlayer` (montée une fois
 * dans `AppLayout`) résout la source et la joue.
 */
import { create } from 'zustand'

/**
 * - `local` : fichier choisi sur le poste, avant tout envoi (aperçu immédiat).
 * - `source` : original téléversé, servi par le backend (avant traitement).
 * - `processed` : flux HLS chiffré produit par l'encodage (après traitement).
 */
export type PlaybackVariant = 'local' | 'source' | 'processed'

export interface PlayableSource {
  url: string
  /** `hls` : manifeste .m3u8 (lu via hls.js, ou nativement sur Safari). */
  kind: 'file' | 'hls'
}

export interface PlaybackRequest {
  /** Identifie la piste : un second clic sur la même clé met en pause. */
  key: string
  title: string
  variant: PlaybackVariant
  /** Résout la source au moment de jouer (les URL signées expirent vite). */
  load: () => Promise<PlayableSource>
}

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

interface PlayerState {
  current: PlaybackRequest | null
  status: PlayerStatus
  /** Incrémenté à chaque demande de pause/reprise venant de l'extérieur. */
  toggleTick: number
  /** Joue la piste, ou bascule lecture/pause si c'est déjà la piste courante. */
  toggle: (request: PlaybackRequest) => void
  stop: () => void
  setStatus: (status: PlayerStatus) => void
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  current: null,
  status: 'idle',
  toggleTick: 0,
  toggle: (request) => {
    const { current, status } = get()
    // Piste en erreur : un nouveau clic la recharge (nouvelle URL signée).
    if (current?.key === request.key && status !== 'error') {
      set((s) => ({ toggleTick: s.toggleTick + 1 }))
      return
    }
    set({ current: request, status: 'loading' })
  },
  stop: () => set({ current: null, status: 'idle' }),
  setStatus: (status) => set({ status }),
}))

/** Lecture en cours (ou en chargement) pour cette clé ? */
export function useIsPlaying(key: string): boolean {
  return usePlayerStore(
    (s) => s.current?.key === key && (s.status === 'playing' || s.status === 'loading'),
  )
}
