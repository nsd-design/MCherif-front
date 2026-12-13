import { useEffect, useRef, useState } from 'react'
import type Hls from 'hls.js'
import styles from './AudioPlayer.module.css'
import { Icon } from './Icon'
import { usePlayerStore, type PlaybackVariant } from '../store/player'
import { toast } from '../store/toast'
import { errorMessage } from '../i18n/errors'
import { formatClock } from '../lib/format'

const VARIANT_LABEL: Record<PlaybackVariant, string> = {
  local: 'Fichier local · avant envoi',
  source: 'Original · avant traitement',
  processed: 'Version chiffrée · après traitement',
}

const PLAYBACK_ERROR = 'Lecture impossible. Réessayez.'

/**
 * Barre de lecture globale, montée une fois dans `AppLayout`. Résout la source
 * de la piste demandée au store, la joue (fichier direct, ou HLS via hls.js /
 * lecture native Safari) et détruit tout état de lecture au changement de
 * piste ou à la fermeture.
 */
export function AudioPlayer() {
  const current = usePlayerStore((s) => s.current)
  const status = usePlayerStore((s) => s.status)
  const toggleTick = usePlayerStore((s) => s.toggleTick)
  const setStatus = usePlayerStore((s) => s.setStatus)
  const stop = usePlayerStore((s) => s.stop)

  const audioRef = useRef<HTMLAudioElement>(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  // Chargement de la piste courante.
  useEffect(() => {
    const audio = audioRef.current
    if (!current || !audio) return
    let cancelled = false
    let hls: Hls | null = null
    setTime(0)
    setDuration(0)

    function fail(error?: unknown) {
      if (cancelled) return
      setStatus('error')
      toast.error(error === undefined ? PLAYBACK_ERROR : errorMessage(error))
    }

    function start() {
      audio?.play().catch((e: unknown) => {
        // Interruption volontaire (changement de piste) : pas une erreur.
        if (e instanceof DOMException && e.name === 'AbortError') return
        fail()
      })
    }

    current
      .load()
      .then(async (source) => {
        if (cancelled) return
        const nativeHls = audio.canPlayType('application/vnd.apple.mpegurl') !== ''
        if (source.kind === 'file' || nativeHls) {
          audio.src = source.url
          start()
          return
        }
        // hls.js n'est chargé qu'à la première écoute d'une version chiffrée.
        const { default: HlsLib } = await import('hls.js')
        if (cancelled) return
        if (!HlsLib.isSupported()) {
          fail()
          return
        }
        hls = new HlsLib()
        hls.on(HlsLib.Events.ERROR, (_event, data) => {
          if (data.fatal) fail()
        })
        hls.attachMedia(audio)
        hls.loadSource(source.url)
        start()
      })
      .catch(fail)

    return () => {
      cancelled = true
      hls?.destroy()
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
  }, [current, setStatus])

  // Sortie de l'espace admin (déconnexion) : ne pas retrouver la piste au retour.
  useEffect(() => () => stop(), [stop])

  // Bascule lecture/pause demandée depuis un bouton de la page.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || toggleTick === 0) return
    if (audio.paused) audio.play().catch(() => setStatus('error'))
    else audio.pause()
  }, [toggleTick, setStatus])

  const playing = status === 'playing'
  const loading = status === 'loading'

  function togglePlay() {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) audio.play().catch(() => setStatus('error'))
    else audio.pause()
  }

  return (
    <div className={styles.bar} hidden={!current} role="region" aria-label="Lecteur audio">
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => setStatus('playing')}
        onPause={() => setStatus('paused')}
        onWaiting={() => setStatus('loading')}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onEnded={() => setStatus('paused')}
        onError={() => {
          // Un <audio> vidé au démontage déclenche aussi `error` : l'ignorer.
          if (current && audioRef.current?.getAttribute('src')) {
            setStatus('error')
            toast.error(PLAYBACK_ERROR)
          }
        }}
      />
      {current && (
        <>
          <button
            type="button"
            className={styles.play}
            onClick={togglePlay}
            disabled={status === 'error'}
            aria-label={playing || loading ? 'Mettre en pause' : 'Lire'}
          >
            <Icon name={playing || loading ? 'pause' : 'play'} size={14} />
          </button>
          <div className={styles.info}>
            <div className={styles.title}>{current.title}</div>
            <div className={styles.variant}>
              {status === 'error' ? 'Lecture impossible' : VARIANT_LABEL[current.variant]}
            </div>
          </div>
          <div className={styles.timeline}>
            <span className={styles.time}>{formatClock(time)}</span>
            <input
              type="range"
              className={styles.range}
              min={0}
              max={Number.isFinite(duration) && duration > 0 ? duration : 0}
              step={1}
              value={Math.min(time, Number.isFinite(duration) ? duration : time)}
              onChange={(e) => {
                const audio = audioRef.current
                if (audio) audio.currentTime = Number(e.target.value)
              }}
              aria-label="Position de lecture"
              aria-valuetext={`${formatClock(time)} sur ${formatClock(duration)}`}
              disabled={!(Number.isFinite(duration) && duration > 0)}
            />
            <span className={styles.time}>{formatClock(duration)}</span>
          </div>
          <button
            type="button"
            className={styles.close}
            onClick={stop}
            aria-label="Fermer le lecteur"
          >
            <Icon name="close" size={14} />
          </button>
        </>
      )}
    </div>
  )
}
