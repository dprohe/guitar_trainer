import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'android', 'test-results', 'playwright-report', 'release', 'docs/_build'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // core stays free of UI, audio and storage so it can be reviewed and tested alone
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: ['react*', 'dexie*', '**/audio/*', '**/data/*', '**/ui/*', '**/modules/*'],
      }],
    },
  },
  {
    // Playwright requires the first argument to be a destructuring pattern
    files: ['tests/e2e/**/*.ts', 'docs/*.ts'],
    rules: { 'no-empty-pattern': 'off' },
  },
)
