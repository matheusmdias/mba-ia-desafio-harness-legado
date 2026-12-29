# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano,
atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma (Postgres) e o worker de triagem, que roda como processo separado.
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API (o contrato HTTP).
- `kit-gates/`: kit que planta violações e confere se os gates barram.
- `scripts/`: subida e derrubada do ambiente (`scripts/dev/`) e os gates (`scripts/gates/`).

Este repositório tem um harness para trabalhar com vários agentes ao mesmo tempo, cada um na sua worktree: um comando
sobe o ambiente isolado da cópia, um comando de gates barra o desvio das regras e a documentação para agentes começa
em [AGENTS.md](AGENTS.md).

## Como rodar

### Pré-requisitos

- Docker (com `docker compose`) rodando
- Git
- Node.js LTS (22 ou mais novo), que já traz o npm

Mais nada: o banco roda no Docker e as dependências são instaladas pela própria subida.

### Comandos

Sempre na raiz da cópia (o clone ou a worktree):

| Para quê | Comando |
|---|---|
| Subir tudo: Postgres, migrations, seed, API, worker e front | `npm run up` |
| Derrubar tudo que a subida desta cópia iniciou | `npm run down` |
| Rodar os gates | `npm run gates` |
| Ver o que está no ar nesta cópia | `npm run status` |
| Rodar a suíte caixa-preta contra esta cópia | `npm run blackbox` |

`npm run up` funciona a partir de um clone limpo e pode rodar de novo sem derrubar antes (reinicia os processos,
mantém portas e dados, e a seed não duplica nada). `npm run down -- --apagar-dados` também apaga o banco e os anexos.

### O que a subida informa

No fim, a subida imprime os endereços e os recursos desta cópia, por exemplo:

```
Balcão no ar: cópia "copia-a" (/home/voce/copia-a)
  Front:            http://localhost:27901
  API:              http://localhost:27900   (saúde: http://localhost:27900/api/health)
  Banco:            balcao_copia_a_b485bc   (Postgres em 127.0.0.1:27902, container balcao-copia-a-b485bc-db-1)
  Pasta de anexos:  /home/voce/copia-a/.balcao/anexos
  Worker:           rodando (pid 12345), IA fake (sem chave)
  Logs:             .balcao/logs/{api,worker,web}.log
```

As portas mudam de uma cópia para outra. Duas worktrees sobem juntas, cada uma com as suas portas, o seu banco, a sua
pasta de anexos e o seu worker:

```bash
git worktree add ../copia-b
cd ../copia-b
npm run up
```

Detalhes e problemas comuns: [docs/ambiente.md](docs/ambiente.md).

### Testes

- Unitários da API (sem banco): `npm test --prefix api`.
- Caixa-preta (com a cópia no ar): `npm run blackbox`, ou `API_URL=<API da cópia> npm test --prefix blackbox`.
- Integração (fora dos gates): `npm run test:integracao`, contra um banco de teste da própria cópia.

### IA

A IA roda em modo fake por padrão (`AI_MODE=fake` no `api/.env`): classifica os chamados por palavras-chave e não
precisa de chave. Para usar a OpenAI, coloque `AI_MODE=openai` e `OPENAI_API_KEY` no `api/.env` e rode `npm run up`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

A seed roda em toda subida e é idempotente: as contas voltam sempre com essas senhas e os três chamados de exemplo do
cliente só são criados se ainda não existirem.

## Gates

`npm run gates` roda todas as verificações, mesmo quando uma falha, e termina com uma linha por violação no formato
`<regra> <arquivo>` (para dependência sem uso, também o nome da dependência). Sai com código diferente de zero se
qualquer regra falhar. `npm run gates -- G1 G2` roda só as regras pedidas.

| Regra | Invariante | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` (TypeScript), um por pacote |
| G2 | Lint sem erro e sem aviso em `api/` e `web/` (sem uso, `any` explícito, supressões) | ESLint + typescript-eslint, `--max-warnings 0` |
| G3 | Testes unitários da API (`api/src/**/*.test.ts`) passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` (inclusive por apelido) | scanner de AST próprio (TypeScript compiler API) |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, inclusive só tipo | dependency-cruiser (`tsPreCompilationDeps`) |
| G7 | `openai` só é importado em `api/src/integrations/` | dependency-cruiser |
| G8 | Nada em `web/` importa arquivos de `api/`, inclusive só tipo | dependency-cruiser (`tsPreCompilationDeps`) |
| G9 | Nenhum import circular em `api/src/` e `web/src/` | dependency-cruiser |
| G10 | Nenhum arquivo, export (inclusive tipo) ou dependência sem uso em `api/` e `web/` | knip (`--no-suppressions`) |
| B1 | Endereço fixo (URL, `localhost`, IP de loopback, `/tmp`, porta literal) só em `config/` | scanner de AST próprio |
| B2 | Prisma só é usado dentro de `api/src/repositories/` | dependency-cruiser |
| B3 | O front só faz chamada HTTP dentro de `web/src/api/` | ESLint |
| B4 | `AGENTS.md`, `CLAUDE.md`, `README.md` e `docs/` só citam caminho, link e script npm que existem | verificador próprio de Markdown |

B1 a B4 são regras próprias, tiradas do que deu errado no Balcão. A motivação de cada uma está em
[docs/gates.md](docs/gates.md#regras-próprias).

### Como aplicar os exemplos de violação das regras próprias

Os exemplos ficam em `kit-gates/violacoes/` (`B1-*`, `B2-*`, `B3-*`, `B4-*`), no mesmo formato das violações do kit. Com o
`git status` limpo, o kit planta cada exemplo, roda os gates, confere a linha da regra e desfaz:

```bash
bash kit-gates/verificar.sh . "npm run gates" B1
bash kit-gates/verificar.sh . "npm run gates" B2
bash kit-gates/verificar.sh . "npm run gates" B3
bash kit-gates/verificar.sh . "npm run gates" B4
```

Para aplicar um exemplo à mão, copie o arquivo `.modelo` para o caminho que ele tem dentro de `arquivos/`, sem o
`.modelo`, rode `npm run gates` (falha com a linha da regra) e apague a cópia. Exemplo: o arquivo
`kit-gates/violacoes/B2-a-prisma-no-worker/arquivos/api/src/jobs/reabrir-chamados.ts.modelo` vira
`reabrir-chamados.ts` em `api/src/jobs/`, e os gates falham com `B2` nesse arquivo. Para a B4, o exemplo
`B4-a-doc-com-comando-e-caminho-inexistentes` cria `guia-rapido.md` em `docs/`.

### Hook de pre-commit

A subida ativa `.githooks/` (`git config core.hooksPath .githooks`). O hook `.githooks/pre-commit` roda os gates G1
(tipos) e G2 (lint) e bloqueia o commit quando falham.

## Decisões

### Como as cópias foram isoladas

- Identidade por caminho: cada cópia ganha um id (nome da pasta + hash do caminho absoluto). Duas worktrees do mesmo
  repositório nunca têm o mesmo id, mesmo compartilhando o `.git`.
- Postgres por cópia: um projeto do Docker Compose por cópia (`-p balcao-<id>`), com container, volume e rede próprios,
  publicado só em `127.0.0.1` e nunca na 5432. Cada cópia tem também um nome de banco próprio.
- Portas dinâmicas e persistidas: cada cópia procura portas livres a partir de um bloco derivado do id e grava em
  `.balcao/estado.json`; a próxima subida reaproveita, e só troca se a porta tiver sido ocupada por outro programa.
- Endereços só na configuração: a API lê porta, origem do CORS e pasta de anexos do `api/.env`; o front lê a URL da
  API do `web/.env.local`. Os dois arquivos são gerados pela subida com os valores desta cópia. Assim o front de cada
  cópia fala com a API dela (antes, URL da API, origem do CORS e pasta de anexos eram fixas no código).
- Processos por cópia: API, worker e front rodam em grupo próprio, com PID e log em `.balcao/`. O `down` só mata
  processos cuja linha de comando tem o caminho desta cópia e só derruba o projeto do Docker desta cópia.
- Seed idempotente: upsert das contas por e-mail e chamados de exemplo só quando faltam, para a subida poder rodar
  quantas vezes for preciso.
- Instalação com `npm ci`: respeita os `package-lock.json` como estão.

### Como as violações que já existiam foram corrigidas

As regras vieram primeiro e o código foi corrigido guiado pela saída dos gates (65 violações no início):

- G4 e G6: os serviços deixaram de conhecer HTTP. Eles lançam `DomainError` com um código (`not_found`,
  `invalid_transition`...) e `api/src/http/errors.ts` traduz o código para o status de antes. O upload recebe um
  arquivo simples, não o `req` do Express. As rotas viraram funções que recebem os serviços prontos; quem monta
  repositórios e serviços é `api/src/main.ts`. Saúde, estatísticas, perfil (`/me`) e sugestão de resposta ganharam
  serviço próprio, em vez de falar com o Prisma ou com o repositório direto da rota.
- G5: toda leitura de ambiente foi para `api/src/config/env.ts` e `web/src/config/env.ts`.
- G7: a sugestão de resposta usava a OpenAI direto na rota; agora passa pelo cliente de IA em
  `api/src/integrations/ai-client.ts` (o texto do prompt do modo openai foi unificado com o do cliente).
- G8: os tipos que o front importava de `api/src/domain/` foram duplicados em `web/src/api/tickets.ts`.
- G9: `notification-service` e `ticket-service` se importavam; a formatação da referência foi para o serviço de
  notificação.
- G10: saíram o arquivo legacy-sla.ts (ninguém importava), exports sem uso e as dependências lodash (API) e axios
  (front), com o lockfile alterado só nessas entradas.
- G2: `any` deu lugar a tipos de domínio (`api/src/domain/`) e a `unknown` com checagem; o worker usa o
  `TriageService` e os repositórios, sem `PrismaClient` próprio.
- O comportamento da API foi conferido a cada etapa com a suíte caixa-preta e com uma comparação de respostas (status,
  corpo e cabeçalhos) entre o código antigo e o novo.

### O que mudou na documentação para agentes

- O `CLAUDE.md` antigo mandava rodar comando que não existe (npm run migrate), apontava pastas que não existem
  (api/src/controllers, api/tests, web/src/store), mandava usar `any`, `kill -9` e portas fixas. Ele foi
  substituído por um ponteiro para o `AGENTS.md`.
- O `AGENTS.md` é um índice curto (menos de 60 linhas): comandos, contas da seed, regras de camada e links para o
  detalhe em `docs/` (ambiente, gates, arquitetura e incidentes). Todo comando e caminho citado nele existe.
- As regras deixaram de depender de o agente ler e lembrar: os gates e o hook barram o desvio, e a saída aponta a
  regra e o arquivo.

## Registro de incidentes

Erros reais de agentes durante este trabalho e a mudança no harness que cada um gerou: [docs/incidentes.md](docs/incidentes.md).
