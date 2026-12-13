/*
 * Jeux de données partagés par les tests de sécurité.
 * Les jetons ont la forme d'un JWT (header.payload.signature) mais ne sont pas
 * signés : le front ne vérifie jamais la signature, seul le backend le fait.
 */
export const JWT_A = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIn0.c2lnbmF0dXJlLUE'
export const JWT_B = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIn0.c2lnbmF0dXJlLUI'

/** Charges utiles XSS classiques : aucune ne doit produire de nœud exécutable. */
export const XSS_PAYLOADS = [
  '<img src=x onerror="window.__xss=1">',
  '<script>window.__xss=1</script>',
  '<svg/onload=window.__xss=1>',
  '"><iframe src="javascript:window.__xss=1"></iframe>',
  'javascript:window.__xss=1',
]

/** Charges utiles d'injection SQL : doivent partir telles quelles, encodées, jamais interprétées. */
export const SQLI_PAYLOADS = [
  "' OR '1'='1",
  "'; DROP TABLE prayers;--",
  '1 UNION SELECT password FROM admins',
  "admin'--",
]

export const emptyPage = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }
