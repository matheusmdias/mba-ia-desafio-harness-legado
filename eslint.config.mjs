// Lint do Balcão (gate G2 e regra própria B3). Rodado por `npm run gates`.
// Escopo: todo arquivo de código em api/ e web/. Nenhum arquivo de api/src ou web/src fica de fora.
import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Mensagem da regra própria B3. O marcador "(regra-b3)" é o que scripts/gates/run.mjs troca pelo ID B3 na lista
// final. Ele é minúsculo de propósito: se esse mapeamento quebrar, a linha sai como G2 sem a palavra "B3" e o
// kit-gates acusa "sem o ID", em vez de aceitar a violação com o ID errado.
const B3_MESSAGE = 'Chamadas HTTP só em web/src/api/ (use as funções de lá). (regra-b3)'

export default defineConfig(
  {
    // Só pastas geradas e o que não é código do Balcão. api/src e web/src nunca entram aqui.
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**'],
  },
  {
    linterOptions: {
      // Comentário de supressão não vale: com noInlineConfig, todo `eslint-disable` vira aviso,
      // e o gate roda com zero aviso permitido.
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { vars: 'all', args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'all', ignoreRestSiblings: false },
      ],
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': false },
      ],
    },
  },
  {
    files: ['api/**/*.{ts,mts,cts,js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['web/**/*.{ts,tsx,js,jsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['web/*.{ts,mts,js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    // B3: o front só fala com a API pela camada web/src/api/ (base da URL num lugar só).
    files: ['web/src/**/*.{ts,tsx,js,jsx}'],
    ignores: ['web/src/api/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: B3_MESSAGE },
        { name: 'XMLHttpRequest', message: B3_MESSAGE },
        { name: 'WebSocket', message: B3_MESSAGE },
        { name: 'EventSource', message: B3_MESSAGE },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'fetch', message: B3_MESSAGE },
        { object: 'globalThis', property: 'fetch', message: B3_MESSAGE },
        { object: 'self', property: 'fetch', message: B3_MESSAGE },
        { object: 'navigator', property: 'sendBeacon', message: B3_MESSAGE },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'axios', message: B3_MESSAGE },
            { name: 'ky', message: B3_MESSAGE },
          ],
        },
      ],
    },
  },
)
