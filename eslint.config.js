import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'playwright-report', 'test-results', 'src/api/generated']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // Sécurité : aucune exécution de code dynamique.
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-syntax': [
        'error',
        // Sécurité (XSS) : aucun HTML brut injecté dans le DOM. React échappe
        // tout texte ; contourner cet échappement est interdit.
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'XSS : dangerouslySetInnerHTML est interdit. Afficher le contenu comme texte.',
        },
        {
          selector: "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]",
          message: 'XSS : innerHTML/outerHTML est interdit. Utiliser textContent ou du JSX.',
        },
        {
          selector: "CallExpression[callee.property.name=/^(insertAdjacentHTML|write|writeln)$/]",
          message: 'XSS : insertAdjacentHTML/document.write est interdit.',
        },
        // Sécurité des jetons : jamais de jeton dans le stockage navigateur.
        {
          selector:
            "CallExpression[callee.property.name='setItem'] > Literal[value=/token|jwt|bearer|refresh|password/i]",
          message: 'Jetons et secrets en mémoire uniquement (voir src/api/tokenStore.ts).',
        },
        // Aucune couleur en dur dans les composants : les hex ne vivent que dans theme/.
        {
          selector:
            "Literal[value=/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/]",
          message:
            'Aucune couleur en dur : utiliser les tokens (var(--...) en CSS, ou theme/tokens.ts).',
        },
      ],
    },
  },
  {
    // E2E Playwright et scripts Node : exécutés hors navigateur.
    files: ['e2e/**/*.ts', 'playwright.config.ts', 'scripts/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    // Les tests manipulent volontairement des charges utiles « javascript: ».
    files: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'e2e/**/*.ts'],
    rules: { 'no-script-url': 'off' },
  },
  {
    // Les couleurs brutes sont autorisées uniquement dans la source de tokens.
    files: ['src/theme/tokens.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
])
