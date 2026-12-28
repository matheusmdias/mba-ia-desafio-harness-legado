# Registro de incidentes

Erros reais cometidos por agentes durante a instalação do harness do Balcão. Cada entrada diz o que aconteceu, a
mudança no harness que impede a repetição e o commit dessa mudança (`git show --stat <hash>`).

Ao errar de um jeito que o harness deveria ter evitado, acrescente uma entrada aqui e mude o harness no mesmo
movimento (gate, hook, script ou documento), num commit próprio.

## 1. Uma opção do dependency-cruiser desligava em silêncio as regras de pacote

- **Agente:** Claude Code (Claude Opus), ao escrever a configuração dos gates.
- **O que aconteceu:** a primeira versão do `.dependency-cruiser.cjs` tinha `node_modules` na opção `exclude`, para
  "não analisar dependências". O `exclude` tira os módulos do grafo junto com as arestas que chegam neles, então as
  regras sobre pacotes (G4 com `@prisma/client`, G6 com `express` e `multer`, G7 com `openai`, B2 com Prisma) nunca
  disparariam, e os gates continuariam passando. O erro foi notado na revisão e comprovado: um arquivo novo em
  `api/src/services/` com `import type { Request } from 'express'` dava 0 violações com a opção e 1 (G6) sem ela.
- **Mudança no harness:** o `kit-gates/` ganhou 36 violações escritas de outro jeito, além das 19 originais (import
  só de tipo do Express, `multer`, subpath do Prisma, `require('openai')`, tipo da OpenAI no worker, entre outras), para
  que qualquer opção que desligue uma regra faça o kit acusar `NÃO BARRADA`. A configuração ganhou um aviso junto da
  opção, e o `AGENTS.md` manda rodar o kit sempre que a configuração de um gate mudar.
- **Commit:** `fbb977c719`

## 2. Cópias de teste num lugar que o Docker não enxerga

- **Agente:** Claude Code (Claude Opus), ao testar a subida em cópias descartáveis.
- **O que aconteceu:** o agente criou cópias de teste dentro de `/tmp` e rodou o Docker Compose nelas. O erro foi
  `no configuration file provided: not found` e, com `-f`, que o `docker-compose.yml` "não existe", embora existisse.
  A causa: o Docker daquela máquina é instalado via snap, que só enxerga a home do usuário (o Docker Desktop tem a
  mesma limitação com pastas não compartilhadas). A primeira versão do `npm run up` só mostraria esse erro enganoso
  depois de uns 30 segundos de `npm ci`, sem dizer o motivo.
- **Mudança no harness:** o `npm run up` confere, antes de instalar qualquer coisa, se o Docker consegue ler a pasta
  da cópia (`docker compose config`) e, se não consegue, diz a causa e o que fazer (clonar dentro da home). O caso
  entrou nos problemas comuns de `docs/ambiente.md`.
- **Commit:** `bc2c3e7536`

