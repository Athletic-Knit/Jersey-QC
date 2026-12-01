// The lint rules for the app and the hub (`npx eslint src hub-plugin.js
// replay-plugin.js`, run before every commit): ESLint's recommended rules, the
// React hooks rules and Vite's fast-refresh rule. An unused name that starts
// with a capital or "_" is allowed (constants kept on purpose, `_usage`).
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },
  // The database tools run in Node (docs/DATABASE.md).
  {
    files: ['db/**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.node } },
  },
])
