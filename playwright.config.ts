import { defineConfig, devices } from '@playwright/test'

/*
 * E2E sur le BUILD de production (`vite preview`), pas sur le serveur de dev :
 * c'est ce build qui porte la CSP et qui sera déployé.
 *
 * Deux projets :
 * - `mocked`     : l'API est simulée par `page.route` (e2e/support/mockApi.ts).
 *                  Aucun backend requis — tourne sur chaque push/PR.
 * - `full-stack` : vrai backend Spring Boot derrière le proxy de preview
 *                  (VITE_API_PROXY_TARGET). Activé par E2E_FULL_STACK=1.
 */
const PORT = 4173
const fullStack = process.env.E2E_FULL_STACK === '1'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'mocked',
      testIgnore: /full-stack\//,
      use: { ...devices['Desktop Chrome'] },
    },
    ...(fullStack
      ? [{ name: 'full-stack', testMatch: /full-stack\/.*\.spec\.ts/, use: { ...devices['Desktop Chrome'] } }]
      : []),
  ],
  webServer: {
    // En CI le build est déjà produit par l'étape précédente (E2E_SKIP_BUILD=1).
    command: process.env.E2E_SKIP_BUILD
      ? `pnpm exec vite preview --port ${PORT} --strictPort`
      : `pnpm exec vite build && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
