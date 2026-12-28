import { defineConfig } from '@playwright/test'

/** Takes the pictures of the manual from the real app: npm run manual:screenshots */
export default defineConfig({
  testDir: '.',
  testMatch: 'screenshots.ts',
  outputDir: '../test-results',
  timeout: 90_000,
  use: { actionTimeout: 10_000 },
  fullyParallel: true,
  workers: 3,
})
