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
  opção, e o `AGENTS.md` manda rodar o kit sempre que a configuração de um gate mudar. A correção da configuração
  em si entrou no commit `6c5317d` (o primeiro dos gates, que já saiu sem a opção); o que impede a repetição é o commit
  das violações extras, `fbb977c`.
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

## 3. Comando documentado que não funcionava

- **Agente:** Claude Code (Claude Opus), ao escrever `docs/ambiente.md`.
- **O que aconteceu:** para os testes de integração, o agente documentou um comando com npx --prefix api prisma
  migrate deploy. Ao rodar o comando para conferir, ele falhou com `schema.prisma: file not found`: o `npx --prefix`
  acha o binário em `api/`, mas roda na raiz, onde não há schema. É o mesmo tipo de erro do `CLAUDE.md` antigo, que
  mandava rodar um script npm inexistente e apontava três pastas inexistentes. Na primeira rodada do verificador
  criado por causa disso, ele ainda achou no `README.md` um npm test sem --prefix, que falharia na raiz.
- **Mudança no harness:** a regra própria B4 nos gates: tudo que `AGENTS.md`, `CLAUDE.md`, `README.md` e `docs/` citam
  entre crases ou como link (caminho, link relativo, script npm, com ou sem `--prefix`) precisa existir. A receita
  manual virou um comando só, `npm run test:integracao`, que cria e migra o banco de teste da própria cópia.
- **Commit:** `7797f651ae`

## 4. Regra própria saía com o ID de outra regra

- **Agente:** Claude Code (Claude Opus), ao montar `scripts/gates/run.mjs`. Quem achou foi um agente revisor
  independente, que plantou violações de cada regra num clone novo.
- **O que aconteceu:** as violações da regra própria B3 (chamada HTTP do front fora de `web/src/api/`) apareciam na
  lista final como `G2 <arquivo> ([B3] ...)`, e `npm run gates -- B3` passava com a violação no lugar. O regex que lê o
  marcador da regra era ancorado no início da mensagem, mas o ESLint escreve o próprio texto antes da mensagem da
  regra. O kit não pegou porque contava a linha como barrada só por conter "[B3]".
- **Mudança no harness:** o marcador passou a ser lido sem âncora, e o kit agora exige a linha no formato exato
  (`B3 <arquivo>`); com o regex antigo, ele acusa `fora do formato`. Na mesma revisão apareceu que a G5 não pegava
  apelidos (`const p = process; p.env.X`); o scanner passou a seguir esses nomes, com exemplos novos no `kit-gates/`.
- **Commit:** `dc79526308`
