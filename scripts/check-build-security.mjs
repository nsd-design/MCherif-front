#!/usr/bin/env node
/*
 * Contrôle de sécurité du build de production (dist/). Lancé en CI après
 * `pnpm build` ; échoue (exit 1) à la première catégorie de défaut trouvée.
 *
 * - Aucune source map publiée (exposerait le code source).
 * - Aucun secret embarqué : JWT, clé privée, jeton GitHub/AWS, mot de passe.
 * - Aucune URL d'API en clair (http://) hors localhost en dev : les échanges
 *   avec l'API doivent être chiffrés (HTTPS) dès que l'API est distante.
 * - index.html porte une CSP sans 'unsafe-inline'/'unsafe-eval' pour les scripts.
 *
 * Usage : node scripts/check-build-security.mjs [dossier=dist]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = process.argv[2] ?? 'dist'
const failures = []

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

let files
try {
  files = walk(root)
} catch {
  console.error(`Dossier de build introuvable : ${root} (lancer pnpm build d'abord).`)
  process.exit(1)
}

// 1. Source maps
for (const f of files.filter((f) => f.endsWith('.map'))) failures.push(`source map publiée : ${relative(root, f)}`)

// 2. Secrets
const SECRET_PATTERNS = [
  ['JWT', /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['clé privée', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['jeton GitHub', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['clé AWS', /\bAKIA[0-9A-Z]{16}\b/],
  ['mot de passe en dur', /\b(?:password|passwd|secret)\s*[:=]\s*["'][^"']{6,}["']/i],
]
// 3. API en clair : toute URL http:// autre que localhost ou un identifiant
//    (espaces de noms XML/SVG, $schema JSON de Zod) — jamais requêtés.
const ALLOWED_HTTP = /^http:\/\/(?:localhost|127\.0\.0\.1|www\.w3\.org|json-schema\.org)(?:[/:]|$)/
const HTTP_URL = /http:\/\/[A-Za-z0-9.-]+(?::\d+)?[^\s"'`)]*/g

for (const f of files.filter((f) => /\.(js|css|html|json|txt|webmanifest)$/.test(f))) {
  const text = readFileSync(f, 'utf8')
  const rel = relative(root, f)
  for (const [label, re] of SECRET_PATTERNS) if (re.test(text)) failures.push(`${label} détecté dans ${rel}`)
  for (const url of text.match(HTTP_URL) ?? []) {
    if (!ALLOWED_HTTP.test(url)) failures.push(`URL non chiffrée dans ${rel} : ${url.slice(0, 80)}`)
  }
}

// La variable d'API ne doit jamais pointer vers une origine distante en clair.
const apiBase = process.env.VITE_API_BASE_URL ?? ''
if (apiBase && !/^https:\/\//.test(apiBase) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(apiBase)) {
  failures.push(`VITE_API_BASE_URL doit être en HTTPS : ${apiBase}`)
}

// 4. CSP
const index = files.find((f) => relative(root, f) === 'index.html')
if (!index) failures.push('index.html absent du build')
else {
  const html = readFileSync(index, 'utf8')
  const raw = /<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="([^"]+)"/i.exec(html)?.[1]
  // Vite échappe les apostrophes en entités HTML dans les attributs.
  const csp = raw?.replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  if (!csp) failures.push('index.html : balise CSP absente')
  else {
    const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] ?? ''
    if (!scriptSrc) failures.push('CSP : directive script-src absente')
    if (/'unsafe-(inline|eval)'/.test(scriptSrc)) failures.push(`CSP : script-src trop permissive (${scriptSrc.trim()})`)
    if (!/object-src 'none'/.test(csp)) failures.push("CSP : object-src 'none' manquant")
  }
  if (/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(html)) failures.push('index.html : script inline présent')
}

if (failures.length) {
  console.error(`Contrôle de sécurité du build : ${failures.length} problème(s)`)
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}
console.log(`Contrôle de sécurité du build : OK (${files.length} fichiers analysés)`)
