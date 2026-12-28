# AGENTS.md: Balcão

Central de chamados: API (Express + Prisma + Postgres), worker de triagem (processo separado) e front (React + Vite).
Este arquivo é o índice. O detalhe está nos links abaixo; abra só o que a tarefa pede.

## Comandos (na raiz da cópia; cada clone ou worktree é uma cópia isolada)

| Para quê | Comando |
|---|---|
| Subir tudo desta cópia: Postgres, migrations, seed, API, worker e front | `npm run up` |
| Ver endereços, banco, pasta de anexos e processos desta cópia | `npm run status` |
| Derrubar só o que o `up` desta cópia iniciou | `npm run down` |
| Rodar todos os gates (G1 a G10 e B1 a B4) | `npm run gates` |
| Rodar só algumas regras | `npm run gates -- G1 G2` |
| Suíte caixa-preta contra a API desta cópia | `npm run blackbox` |
| Testes unitários da API | `npm test --prefix api` |
| Testes de integração contra um banco de teste desta cópia | `npm run test:integracao` |
| Conferir se os gates ainda barram violações (pede `git status` limpo) | `bash kit-gates/verificar.sh . "npm run gates"` |

- `npm run up` pode rodar de novo sem `down`: reinicia os processos e mantém portas e dados. Ele imprime os endereços.
- Portas, banco e anexos são escolhidos por cópia e ficam em `.balcao/`. Não fixe porta, não use `kill -9` em porta alheia.
- Dependências: o `up` roda `npm ci`. Só rode `npm install` para mudar dependência de propósito (ele reescreve o lockfile).

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Regras de camada (os gates barram; o porquê está em docs/arquitetura.md)

- `api/src/http/`: rotas, middlewares e tradução de erro para status. Não importa `@prisma/client` nem `api/src/repositories/` (G4).
- `api/src/services/`: regras de negócio. Não importa `express`, `multer` nem `api/src/http/`, nem só o tipo (G6).
  Erro de negócio é `DomainError` (`api/src/domain/errors.ts`); o status HTTP sai de `api/src/http/errors.ts`.
- `api/src/repositories/`: único lugar com Prisma (B2). `api/src/integrations/`: único lugar com `openai` (G7).
- `api/src/config/` e `web/src/config/`: únicos lugares com `process.env`/`import.meta.env` (G5) e com endereço fixo (B1).
- `api/src/main.ts` (API) e `api/src/jobs/triage-worker.ts` (worker) montam as dependências.
- `web/` nunca importa `api/`, nem só o tipo (G8). Chamada HTTP do front só em `web/src/api/` (B3).
- Sem import circular (G9), sem arquivo, export ou dependência sem uso (G10), sem `any` e sem supressão (G2).
- Doc não mente (B4): caminho, link e `npm run` citados aqui e em `docs/` precisam existir.

## Onde está o detalhe

- `docs/ambiente.md`: como as cópias são isoladas, o que fica em `.balcao/`, logs e problemas comuns.
- `docs/gates.md`: cada regra, a ferramenta, como ler a saída e os exemplos de violação das regras próprias.
- `docs/arquitetura.md`: camadas, fluxo de uma requisição e onde colocar código novo.
- `docs/incidentes.md`: erros que agentes cometeram aqui e o que mudou no harness por causa deles.
- `README.md`: visão geral para humanos.

## Antes de dizer que terminou

1. `npm run gates` passa. O hook de pre-commit (`.githooks/pre-commit`) roda G1 e G2; não use `--no-verify`.
2. Mexeu na API: `npm run up` e `npm run blackbox` passam. Rota, corpo, status e código de erro não podem mudar.
3. Mexeu em configuração de gate: rode o kit (comando acima) e confira que tudo saiu `barrada`.
4. Errou de um jeito que o harness deveria ter evitado: registre em `docs/incidentes.md` e mude o harness.
