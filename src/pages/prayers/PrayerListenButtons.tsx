import styles from './PrayerListenButtons.module.css'
import { PlayButton } from '../../components/PlayButton'
import {
  processedPlayback,
  processedUnavailable,
  sourcePlayback,
} from '../../lib/prayerPlayback'
import type { EncodingState, PrayerStatus } from '../../api/types'

interface PrayerListenButtonsProps {
  id: string
  title?: string
  status?: PrayerStatus
  /** État d'encodage connu (écran de publication) ; sinon déduit du statut. */
  encoding?: EncodingState
  /** Masquer l'original (déjà écoutable autrement, ex. fichier local). */
  hideSource?: boolean
}

/** Écoute avant traitement (original) et après traitement (version chiffrée). */
export function PrayerListenButtons({
  id,
  title,
  status,
  encoding,
  hideSource,
}: PrayerListenButtonsProps) {
  const name = title || 'Sans titre'
  return (
    <div className={styles.row}>
      {!hideSource && (
        <PlayButton
          request={sourcePlayback(id, title)}
          label={`Écouter l’original de « ${name} », avant traitement`}
          text="Écouter l’original"
        />
      )}
      <PlayButton
        request={processedPlayback(id, title)}
        label={`Écouter la version chiffrée de « ${name} », après traitement`}
        text="Écouter la version chiffrée"
        disabled={processedUnavailable(status, encoding)}
        disabledReason="Disponible une fois l’encodage terminé"
      />
    </div>
  )
}
