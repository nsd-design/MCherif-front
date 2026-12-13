/*
 * Stockage de l'ACCESS TOKEN — en mémoire uniquement (variable de module).
 *
 * Le refresh n'est plus manipulé par le front : le backend le pose dans un
 * cookie `mc_admin_refresh` (HttpOnly, Secure, SameSite=Strict,
 * Path=/api/v1/admin/auth). Le JavaScript n'y a pas accès — c'est précisément
 * ce qui protège la session d'une exfiltration par XSS. Ne jamais tenter de le
 * lire ni de le recopier ailleurs.
 *
 * Le cookie survivant au rechargement, la session est rétablie au démarrage via
 * `POST /admin/auth/refresh` (voir store/auth.ts → bootstrap).
 */
import type { TokenResponse } from './types'

let accessToken: string | null = null
let accessExpiresAt: number | null = null // epoch ms

/*
 * Forme d'un JWT compact (header.payload.signature, base64url). Le backend
 * n'émet que des JWT : tout autre contenu est un jeton non conforme (réponse
 * corrompue, proxy fautif, tentative d'injection d'en-tête via CR/LF) et ne doit
 * jamais finir dans `Authorization`.
 */
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

export function isWellFormedToken(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 8192 && JWT_SHAPE.test(value)
}

/**
 * N'exploite que `accessToken`/`expiresIn` : le refresh part en cookie.
 * Renvoie `false` (et purge la session) si le jeton reçu n'est pas conforme.
 */
export function setTokens(tokens: TokenResponse | null | undefined): boolean {
  if (!isWellFormedToken(tokens?.accessToken)) {
    clearTokens()
    return false
  }
  accessToken = tokens.accessToken
  const ttl = tokens.expiresIn
  accessExpiresAt =
    typeof ttl === 'number' && Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl * 1000 : null
  return true
}

export function clearTokens(): void {
  accessToken = null
  accessExpiresAt = null
}

export function getAccessToken(): string | null {
  return accessToken
}

export function hasSession(): boolean {
  return accessToken !== null
}

export function isAccessExpired(): boolean {
  return accessExpiresAt !== null && Date.now() >= accessExpiresAt
}
