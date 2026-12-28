import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  use: { actionTimeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  projects: [
    { name: 'app', grepInvert: /live playback/ },
    // Measures real time, so it runs alone after the others have finished.
    { name: 'live-timing', grep: /live playback/, dependencies: ['app'] },
  ],
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: false,
  },
})
