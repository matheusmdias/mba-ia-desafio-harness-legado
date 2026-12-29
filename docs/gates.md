# Gates do Balcão

`npm run gates` roda todas as verificações, sem parar na primeira falha, e termina com uma linha por violação:

```
Gates: FALHARAM. Detalhe de cada regra em docs/gates.md. Violações (2):
G4 api/src/http/routes/stats.ts  (importa api/src/repositories/prisma.ts)
G10 api/package.json left-pad  (dependência sem uso)
```

Formato: `<regra> <arquivo> [dependência ou símbolo]  (detalhe)`. Acima da lista, cada ferramenta mostra o próprio
relatório (`[ok]` ou `[FALHA]`, com linha e coluna). O comando sai com código 1 se houver violação ou se alguma
ferramenta não rodar (ferramenta que quebra nunca conta como "passou").

- Só algumas regras: `npm run gates -- G1 G2` (é o que o hook de pre-commit roda).
- Lista de regras e ferramentas: `npm run gates -- --regras`.
- Código: `scripts/gates/run.mjs` (orquestra e traduz a saída de cada ferramenta) e `scripts/gates/checks/source-rules.mjs`.
- Dependências: se faltar `node_modules`, o comando roda `npm ci` antes (raiz, `api/` e `web/`).

## As regras

| Regra | O que barra | Ferramenta (configuração) |
|---|---|---|
| G1 | Erro de tipo em `api/` (src, prisma, test) e `web/src` | `tsc --noEmit` de cada pacote (`api/tsconfig.json`, `web/tsconfig.json`) |
| G2 | Erro ou aviso de lint em `api/` e `web/`: variável/import sem uso, `any` explícito, `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`, comentário `eslint-disable` | ESLint + typescript-eslint, `--max-warnings 0` (`eslint.config.mjs`) |
| G3 | Teste unitário da API (`api/src/**/*.test.ts`) falhando ou que não carrega | Vitest (`api/vitest.config.mts`) |
| G4 | `api/src/http/` importando `@prisma/client` ou `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | `process.env` fora de `api/src/config/`; `import.meta.env` fora de `web/src/config/`, inclusive por apelido (`const p = process; p.env`) | scanner de AST (`scripts/gates/checks/source-rules.mjs`) |
| G6 | `api/src/services/` importando `express`, `multer` ou `api/src/http/` | dependency-cruiser |
| G7 | Pacote `openai` importado fora de `api/src/integrations/` (em `api/` ou `web/`) | dependency-cruiser |
| G8 | Qualquer arquivo de `web/` importando arquivo de `api/` | dependency-cruiser |
| G9 | Import circular em `api/src/` ou `web/src/` | dependency-cruiser (`circular: true`) |
| G10 | Arquivo sem uso, export sem uso (inclusive tipo e membro de enum), dependência declarada sem uso em `api/` e `web/` | knip, um por pacote (`api/knip.json`, `web/knip.json`), com `--no-suppressions` |
| B1 | Endereço fixo fora de `config/`: URL com esquema, `localhost`, `127.0.0.1`/`0.0.0.0`, `/tmp/...`, porta literal em `listen()` ou `port:` | scanner de AST (`scripts/gates/checks/source-rules.mjs`) |
| B2 | Prisma (`@prisma/client` ou o cliente de `api/src/repositories/prisma.ts`) usado fora de `api/src/repositories/` | dependency-cruiser |
| B3 | Chamada HTTP no front fora de `web/src/api/` (`fetch`, `window.fetch`, `XMLHttpRequest`, `WebSocket`, axios) | ESLint (`no-restricted-globals`/`-properties`/`-imports`) |
| B4 | Caminho, link ou script npm citado em `AGENTS.md`, `CLAUDE.md`, `README.md` ou `docs/` que não existe | verificador próprio (`scripts/gates/checks/docs-rules.mjs`) |

### Imports só de tipo (G6, G8 e os demais)

O TypeScript apaga `import type` na compilação, e várias ferramentas só olham o JavaScript resultante. O
dependency-cruiser roda com `tsPreCompilationDeps: true`, que analisa o código antes da compilação. Com isso entram
na conta: `import type`, `import { type X }`, `export type { X } from`, `import('x').Tipo`, `typeof import('x')`,
`/// <reference types>`, além de `require()`, `import()` dinâmico, `import x = require()` e re-exportações.

### Sem supressão

- ESLint roda com `noInlineConfig: true`: todo comentário `eslint-disable` vira aviso e o gate falha (zero aviso).
- `@ts-ignore`, `@ts-expect-error` e `@ts-nocheck` são erro de lint (`@typescript-eslint/ban-ts-comment`).
- knip roda com `--no-suppressions`, e export marcado com tag de supressão também vira violação de G10.
- Nenhum arquivo de `api/src` ou `web/src` fica fora das ferramentas. As únicas exceções são as que definem a regra:
  `api/src/config/` e `web/src/config/` em G5 e B1, `web/src/api/` em B3, `api/src/repositories/` em B2 e
  `api/src/integrations/` em G7.

## Regras próprias

### B1: endereço fixo só em `config/`

Motivo: o Balcão achava que era a única cópia no mundo. A origem do CORS (`http://localhost:5173`), a URL da API no
front (`http://localhost:4000`, repetida em três arquivos) e a pasta de anexos (`/tmp/balcao/uploads`) estavam fixas
no código. Com duas worktrees, o front da segunda falava com a API da primeira, o CORS barrava e as duas gravavam
anexos na mesma pasta. Agora todo endereço vem de `config/`, que lê o que o `npm run up` gerou para a cópia.

### B2: Prisma só em `api/src/repositories/`

Motivo: o worker criava o próprio `PrismaClient` com `process.env.DATABASE_URL`, e as rotas de saúde e de
estatísticas consultavam o banco direto. A G4 só cobre `http/`; sem a B2, o mesmo atalho reaparece em
`services/` ou `jobs/` (e com ele a configuração lida fora de `config/`). Quem precisa do banco recebe um repositório.

### B3: chamada HTTP do front só em `web/src/api/`

Motivo: o upload de anexo e o download montavam a URL da API por conta própria, com o endereço fixo e sem passar por
`apiFetch`. Com uma camada única, a base da URL e o token ficam num lugar só e o front de cada cópia fala com a API da
própria cópia. As telas chamam funções de `web/src/api/`.

### B4: a documentação não cita o que não existe

Motivo: o `CLAUDE.md` antigo mandava rodar um script que não existia e apontava três pastas que não existiam, e todo
agente que abria o repositório aprendia errado com ele. Durante este trabalho, um agente também documentou um
comando que falhava (ver [incidentes.md](incidentes.md)). Agora a documentação passa pelo gate como o código: tudo
que está entre crases ou é link precisa existir. Caminho que começa por uma pasta do repositório (`api/`, `web/`,
`docs/`, `scripts/`, `kit-gates/`, `blackbox/`, `.githooks/`) precisa existir; `npm run <script>` e `npm test --prefix <pasta>`
precisam estar no `package.json` certo; link relativo precisa apontar para um arquivo que existe.
Ficam de fora só os arquivos que o `npm run up` gera (`.balcao/`, `api/.env`, `web/.env.local`). Para citar algo
que deixou de existir, escreva em texto corrido, sem crases.

### Exemplos de violação das regras próprias

Ficam em `kit-gates/violacoes/` (formato do kit, arquivos `.modelo`, que nenhuma ferramenta lê fora do teste):
`B1-a-url-fixa-no-servico`, `B1-b-pasta-temporaria-no-worker`, `B1-c-endereco-fixo-no-front`,
`B2-a-prisma-no-worker`, `B2-b-servico-usa-cliente-prisma`, `B3-a-fetch-na-pagina`, `B3-b-window-fetch-no-componente`,
`B3-c-xmlhttprequest-na-pagina`,
`B4-a-doc-com-comando-e-caminho-inexistentes` (cria `guia-rapido.md` em `docs/` com um script e uma pasta que não existem).

Com o `git status` limpo, aplique e confira cada uma (o kit planta, roda os gates, confere a linha e desfaz):

```bash
bash kit-gates/verificar.sh . "npm run gates" B1
bash kit-gates/verificar.sh . "npm run gates" B2
bash kit-gates/verificar.sh . "npm run gates" B3
bash kit-gates/verificar.sh . "npm run gates" B4
```

Para ver uma à mão: copie o arquivo `.modelo` para o caminho que ele tem dentro de `arquivos/`, sem o `.modelo`,
rode `npm run gates` e apague a cópia (o arquivo `reabrir-chamados.ts.modelo` do exemplo `B2-a-prisma-no-worker`
vira `reabrir-chamados.ts` em `api/src/jobs/`).

## Testando os próprios gates

`kit-gates/violacoes/` tem as 19 violações do kit original, os 9 exemplos das regras próprias e outras 40 escritas de outro jeito, para pegar gate que só
reconhece o exemplo do kit: import só de tipo, re-exportação, `import()` dinâmico, `require`, `process.env['X']`,
desestruturação, `globalThis.process.env`, `import { env } from 'node:process'`, apelido de `process` e de `import.meta`, ciclo de três arquivos e ciclo só de
tipo, membro de enum e tipo exportado sem uso, dependência sem uso no front, comentários de supressão, entre outras.

Sempre que mexer na configuração de uma ferramenta de gate, rode o kit inteiro (uns 4 minutos) e confira que tudo
saiu `barrada`: uma opção errada pode desligar uma regra sem aviso nenhum.

```bash
bash kit-gates/verificar.sh . "npm run gates"
```

## Hook de pre-commit

`npm run up` ativa `.githooks/` (`git config core.hooksPath .githooks`). O `.githooks/pre-commit` roda
`node scripts/gates/run.mjs G1 G2` (tipos e lint) e bloqueia o commit se falhar.
