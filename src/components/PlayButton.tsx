import type { MouseEvent } from 'react'
import styles from './PlayButton.module.css'
import { Icon } from './Icon'
import { useIsPlaying, usePlayerStore, type PlaybackRequest } from '../store/player'

interface PlayButtonProps {
  request: PlaybackRequest
  /** Libellé accessible, ex. « Écouter l'original de “Titre” ». */
  label: string
  /** Bouton rond seul (listes) ou bouton avec texte (fiches). */
  text?: string
  disabled?: boolean
  /** Motif affiché en infobulle quand le bouton est désactivé. */
  disabledReason?: string
}

/** Lance / met en pause une piste dans le lecteur global. */
export function PlayButton({ request, label, text, disabled, disabledReason }: PlayButtonProps) {
  const toggle = usePlayerStore((s) => s.toggle)
  const active = useIsPlaying(request.key)

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    // Dans une ligne cliquable (ouverture du tiroir) : ne lancer que la lecture.
    e.stopPropagation()
    toggle(request)
  }

  return (
    <button
      type="button"
      className={text ? styles.withText : styles.round}
      onClick={handleClick}
      disabled={disabled}
      aria-label={active ? `Mettre en pause : ${label}` : label}
      aria-pressed={active}
      title={disabled ? disabledReason : label}
    >
      <span className={text ? styles.iconBubble : undefined}>
        <Icon name={active ? 'pause' : 'play'} size={text ? 11 : 12} />
      </span>
      {text}
    </button>
  )
}
