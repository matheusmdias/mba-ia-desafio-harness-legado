// Regras de import do Balcão (G4, G6, G7, G8, G9 e a regra própria B2). Rodado por `npm run gates`.
// tsPreCompilationDeps: true faz o dependency-cruiser enxergar imports só de tipo
// (`import type`, `export type ... from`, `import('x').T`), que somem na compilação.
// Não mexa nessa opção sem rodar o kit-gates de novo: sem ela, G6 e G8 deixam passar imports de tipo.

const PRISMA = ['(^|/)node_modules/(@prisma/client|\\.prisma/client)(/|$)', '^(@prisma/client|\\.prisma/client)(/|$)']

module.exports = {
  forbidden: [
    {
      name: 'G4',
      comment: 'api/src/http/ não importa @prisma/client nem módulos de api/src/repositories/ (use um serviço).',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: [...PRISMA, '^api/src/repositories/'] },
    },
    {
      name: 'G6',
      comment: 'api/src/services/ não importa express, multer nem api/src/http/, nem só o tipo.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: {
        path: [
          '(^|/)node_modules/(@types/)?(express|express-serve-static-core|multer)(/|$)',
          '^(@types/)?(express|express-serve-static-core|multer)(/|$)',
          '^api/src/http/',
        ],
      },
    },
    {
      name: 'G7',
      comment: 'O pacote openai só é importado em api/src/integrations/.',
      severity: 'error',
      from: { pathNot: '^api/src/integrations/' },
      to: { path: ['(^|/)node_modules/openai(/|$)', '^openai(/|$)'] },
    },
    {
      name: 'G8',
      comment: 'Nada em web/ importa arquivos de api/, nem só o tipo (duplique o tipo em web/src/api/).',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9',
      comment: 'Nenhum import circular em api/src/ nem em web/src/ (contando imports só de tipo).',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
    {
      name: 'B2',
      comment: 'Prisma (o pacote e o cliente de repositories/prisma.ts) só é usado dentro de api/src/repositories/.',
      severity: 'error',
      from: { path: '^api/src/', pathNot: '^api/src/repositories/' },
      to: { path: [...PRISMA, '^api/src/repositories/prisma\\.ts$'] },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'api/tsconfig.json' },
    // node_modules entra no grafo como folha (doNotFollow). Não use `exclude` para ele:
    // exclude apaga as arestas e desliga em silêncio as regras de express, multer, openai e Prisma.
    doNotFollow: { path: '(^|/)node_modules/' },
    exclude: { path: '(^|/)(dist|coverage)/' },
    detectJSDocImports: true,
  },
}
