import { alphaTab } from '@coderline/alphatab-vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), alphaTab()],
  test: {
    // Some tests calculate a lot, which takes longer on a busy computer.
    testTimeout: 30_000,
    include: ['tests/unit/**/*.test.ts'],
  },
})
