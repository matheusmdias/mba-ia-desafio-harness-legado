# Arquitetura do Balcão

Como o código está organizado e por quê. As regras daqui são barradas por `npm run gates` (IDs entre parênteses);
o que cada gate verifica está em [gates.md](gates.md).

## Pastas fixas

As pastas abaixo não mudam de lugar nem de nome (o enunciado do desafio depende delas).

```
api/src/main.ts                 entrada da API: lê a config, monta repositórios e serviços, sobe o Express
api/src/jobs/triage-worker.ts   entrada do worker de triagem (processo separado da API)
api/src/config/                 única leitura de process.env (G5) e único lugar com endereço fixo (B1)
api/src/domain/                 tipos e erros de negócio, sem dependência de nenhuma outra camada
api/src/http/                   Express: app, rotas, middlewares, tradução de erro para status HTTP
api/src/services/               regras de negócio (casos de uso)
api/src/repositories/           acesso a dados com Prisma (único lugar com Prisma: B2)
api/src/integrations/           cliente de IA, fake e OpenAI (único lugar com o pacote openai: G7)
api/src/**/*.test.ts            testes unitários, ao lado do código, sem banco (G3)
api/test/integration/           testes de integração (precisam de banco; fora dos gates)
web/src/main.tsx                entrada do front
web/src/config/                 única leitura de import.meta.env do front (G5)
web/src/api/                    cliente HTTP do front e tipos do contrato da API (único lugar com fetch: B3)
```

## Quem pode importar quem

| Camada | Pode importar | Não pode importar |
|---|---|---|
| `http/` | `services/` (classes e tipos), `domain/`, `config/` | `@prisma/client`, `repositories/` (G4) |
| `services/` | `domain/`, interfaces de `repositories/` | `express`, `multer`, `http/`, nem só o tipo (G6); Prisma (B2) |
| `repositories/` | `@prisma/client`, `domain/`, `config/` | — |
| `integrations/` | `openai`, `domain/` | — |
| `domain/` | nada além de `domain/` | — |
| `main.ts`, `jobs/triage-worker.ts` | tudo (são a raiz de composição) | Prisma direto (B2) |
| `web/` | `web/` | qualquer arquivo de `api/`, nem só o tipo (G8) |

Nenhum import circular em `api/src/` e `web/src/` (G9), contando imports só de tipo.

## Fluxo de uma requisição

1. `http/app.ts` (`createApp`) recebe os serviços prontos e registra as rotas. Ele não cria repositório nenhum.
2. A rota (`http/routes/*.ts`, uma função que devolve um `Router`) lê a requisição, pega o usuário com
   `currentUser(req)` e chama o serviço com dados simples (sem `req`, `res` ou arquivo do multer).
3. O serviço aplica a regra e lança `DomainError(código, mensagem)` quando algo não pode (`domain/errors.ts`).
4. `http/errors.ts` traduz o código para o status (`STATUS_BY_CODE`) e responde `{"error": código, "message": mensagem}`.

Exemplos: `not_found` vira 404, `invalid_transition` vira 409, `file_too_large` vira 413. Código novo de erro:
acrescente em `DomainErrorCode` e o TypeScript obriga a mapear o status em `STATUS_BY_CODE`.

## Onde colocar código novo

- Rota nova: um serviço em `api/src/services/` (com teste ao lado), a rota em `api/src/http/routes/`, e a montagem em
  `api/src/main.ts` e `api/src/http/app.ts`.
- Consulta nova ao banco: método no repositório (`api/src/repositories/`), exposto por uma interface que o serviço recebe.
- Configuração nova: uma chave em `api/src/config/env.ts` (com validação) e no `api/.env.example`; quem precisa recebe
  o valor pela raiz de composição, nunca lendo o ambiente.
- Chamada nova à API no front: uma função em `web/src/api/`; as telas só chamam essas funções.
- Tipo compartilhado entre API e front: duplique em `web/src/api/` (o front não importa `api/`).

## Configuração

- API e worker: `api/.env`, gerado pelo `npm run up` a partir de `api/.env.example` com as portas, o banco e a pasta de
  anexos desta cópia. `api/src/config/env.ts` valida e falha na subida se faltar endereço (não há valor padrão fixo).
- Front: `web/.env.local`, gerado pelo `npm run up` (`VITE_API_URL` e `WEB_PORT`). Sem `VITE_API_URL`, o front para com
  uma mensagem dizendo para rodar o `up`.
- IA: `AI_MODE=fake` por padrão (classifica por palavras-chave, sem chave). `AI_MODE=openai` usa `OPENAI_API_KEY`.
