import { useId, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import styles from './CodeInput.module.css'

interface CodeInputProps {
  /** Chiffres saisis (0 à `length` caractères, uniquement des chiffres). */
  value: string
  onChange: (value: string) => void
  label: string
  length?: number
  autoFocus?: boolean
  disabled?: boolean
}

/**
 * Saisie d'un code numérique, une case par chiffre. La valeur reste une
 * simple chaîne contrôlée par le parent : les cases ne sont qu'une vue.
 * Gère la saisie avec avance automatique, le retour arrière, les flèches et
 * le collage d'un code complet (y compris l'auto-remplissage `one-time-code`).
 */
export function CodeInput({
  value,
  onChange,
  label,
  length = 6,
  autoFocus,
  disabled,
}: CodeInputProps) {
  const labelId = useId()
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const digits = Array.from({ length }, (_, i) => value[i] ?? '')

  function focusAt(index: number) {
    const target = refs.current[Math.max(0, Math.min(length - 1, index))]
    target?.focus()
    target?.select()
  }

  /** Écrit `chars` à partir de la case `start` et place le focus après. */
  function writeFrom(start: number, chars: string) {
    const clean = chars.replace(/\D/g, '')
    if (!clean) return
    // On ne peut pas laisser de trou : la saisie démarre au plus tard à la
    // première case vide.
    const from = Math.min(start, value.length)
    const next = (value.slice(0, from) + clean).slice(0, length)
    onChange(next)
    focusAt(next.length >= length ? length - 1 : next.length)
  }

  function handleChange(index: number, raw: string) {
    // Une case peut contenir l'ancien chiffre + le nouveau : garder le dernier
    // tapé, ou tout le code si le navigateur a auto-rempli plusieurs chiffres.
    const clean = raw.replace(/\D/g, '')
    if (!clean) return
    writeFrom(index, clean.length > 1 && clean.length < length ? clean.slice(-1) : clean)
  }

  function handleKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      e.preventDefault()
      if (digits[index]) {
        onChange(value.slice(0, index) + value.slice(index + 1))
        focusAt(index)
      } else if (index > 0) {
        onChange(value.slice(0, index - 1) + value.slice(index))
        focusAt(index - 1)
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      focusAt(index - 1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      focusAt(Math.min(index + 1, value.length))
    }
  }

  function handlePaste(index: number, e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault()
    writeFrom(index, e.clipboardData.getData('text'))
  }

  return (
    <div className={styles.field}>
      <span className={styles.label} id={labelId}>
        {label}
      </span>
      <div
        className={styles.cells}
        role="group"
        aria-labelledby={labelId}
        style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
      >
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el
            }}
            className={styles.cell}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            maxLength={length}
            value={digit}
            aria-label={`Chiffre ${i + 1} sur ${length}`}
            autoFocus={autoFocus && i === 0}
            disabled={disabled}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onPaste={(e) => handlePaste(i, e)}
            // Pas de redirection ici : le focus change avant le re-rendu, la
            // valeur vue serait périmée. `writeFrom` empêche déjà les trous.
            onFocus={(e) => e.target.select()}
          />
        ))}
      </div>
    </div>
  )
}
