import { describe, expect, it } from 'vitest'
import { defaultPlayback, processedUnavailable } from './prayerPlayback'
import { resolveMediaUrl } from '../api/http'

describe('processedUnavailable', () => {
  it('bloque la version chiffrée pendant un encodage ou après un échec', () => {
    expect(processedUnavailable('ENCODING')).toBe(true)
    expect(processedUnavailable('FAILED')).toBe(true)
  })

  it('laisse le serveur trancher pour un brouillon (encodé puis non publié, ou dépublié)', () => {
    expect(processedUnavailable('DRAFT')).toBe(false)
    expect(processedUnavailable('PUBLISHED')).toBe(false)
  })

  it('suit l’état d’encodage quand il est connu', () => {
    expect(processedUnavailable(undefined, 'TRANSCODING')).toBe(true)
    expect(processedUnavailable(undefined, 'READY')).toBe(false)
  })
})

describe('defaultPlayback', () => {
  it('lit la version diffusée d’un prêche publié, sinon l’original', () => {
    expect(defaultPlayback('p1', 'Titre', 'PUBLISHED').key).toBe('processed:p1')
    expect(defaultPlayback('p1', 'Titre', 'DRAFT').key).toBe('source:p1')
    expect(defaultPlayback('p1', undefined, 'DRAFT').title).toBe('Sans titre')
  })
})

describe('resolveMediaUrl', () => {
  it('préfixe une URL relative de l’origine de l’API', () => {
    expect(resolveMediaUrl('/api/v1/media/a.mp3?exp=1&sig=x')).toBe(
      'http://localhost:3000/api/v1/media/a.mp3?exp=1&sig=x',
    )
  })

  it('garde telle quelle une URL présignée absolue (S3)', () => {
    const s3 = 'https://bucket.s3.amazonaws.com/a.mp3?X-Amz-Signature=x'
    expect(resolveMediaUrl(s3)).toBe(s3)
  })
})
