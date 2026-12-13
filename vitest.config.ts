import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/*
 * Séparé de vite.config.ts : Vitest ne fusionne pas les deux si les deux
 * existent (il ignorerait vite.config.ts). Le proxy /api dev-only n'a de
 * toute façon rien à faire ici — VITE_API_BASE_URL force une origine
 * absolue en test, MSW intercepte les appels réels.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // Les specs Playwright (e2e/) ne sont pas des tests Vitest.
    include: ['src/**/*.test.{ts,tsx}'],
    env: {
      VITE_API_BASE_URL: 'http://localhost:3000',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/api/generated/**', 'src/main.tsx'],
      reporter: ['text-summary', 'lcov', 'json-summary'],
      // Plancher anti-régression sur le code le plus sensible (client HTTP,
      // jetons, auth) ; à relever à mesure que la couverture globale progresse.
      thresholds: {
        'src/api/http.ts': { lines: 80, branches: 70 },
        'src/api/tokenStore.ts': { lines: 90, branches: 80 },
        'src/store/auth.ts': { lines: 55 },
      },
    },
  },
})
