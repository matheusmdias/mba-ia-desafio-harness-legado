# Ambiente do Balcão

Um comando sobe tudo, outro derruba. Cada cópia do repositório (um clone ou uma worktree) é isolada das outras:
portas, banco, pasta de anexos, worker e front próprios. Só é preciso Docker, Git e Node.js LTS (22 ou mais novo).

## Subir: `npm run up`

Na raiz da cópia, a partir de um clone limpo, sem nenhum outro passo:

1. para os processos desta cópia que estiverem no ar (por isso pode rodar de novo sem `down`);
2. instala as dependências com `npm ci` na raiz, em `api/` e em `web/` (só quando o `package-lock.json` muda) e gera
   o Prisma Client;
3. escolhe as portas da API, do front e do Postgres (ver abaixo) e grava em `.balcao/estado.json`;
4. gera `api/.env` (a partir de `api/.env.example`, mantendo o que você mudou em IA, JWT e intervalo da triagem) e
   `web/.env.local`, com os endereços desta cópia;
5. sobe o Postgres desta cópia no Docker e espera ele aceitar conexão;
6. aplica as migrations (`prisma migrate deploy`) e roda a seed, que é idempotente;
7. sobe a API, o worker e o front como processos em segundo plano e espera cada um responder (o front é conferido
   apontando para a API desta cópia);
8. ativa o hook de pre-commit (`git config core.hooksPath .githooks`);
9. imprime os endereços do front e da API, o banco, a pasta de anexos e onde estão os logs.

Rodar `npm run up` de novo reinicia API, worker e front nas mesmas portas, mantém o banco e não duplica a seed.
API e worker rodam com `tsx watch` e o front com o Vite: mudança de código recarrega sozinha.

## Derrubar: `npm run down`

Para o front, o worker e a API desta cópia e remove o container do Postgres dela. Os dados ficam no volume do Docker
e voltam na próxima subida. Para apagar também o banco e os anexos: `npm run down -- --apagar-dados`.
Nada de outra cópia é tocado: o `down` só mata processos cujo caminho é o desta cópia e só derruba o projeto do
Docker desta cópia.

## Como as cópias são isoladas

| Recurso | De onde vem | Exemplo |
|---|---|---|
| Identidade da cópia | nome da pasta + hash do caminho absoluto | `copia-a-1f2e3d` |
| Postgres | um projeto do Docker Compose por cópia (`-p balcao-<identidade>`), com container, volume e rede próprios, publicado só em `127.0.0.1` | `balcao-copia-a-1f2e3d-db-1` |
| Banco | um nome por cópia | `balcao_copia_a_1f2e3d` |
| Portas | bloco de portas derivado do hash (entre 20000 e 29999), conferido livre na subida e guardado em `.balcao/estado.json` | API 21450, front 21451, Postgres 21452 |
| Anexos | `.balcao/anexos/` dentro da cópia | `/caminho/da/copia/.balcao/anexos` |
| Processos | grupo próprio, PID em `.balcao/pids/`, log em `.balcao/logs/` | `.balcao/logs/worker.log` |
| Front e API | `web/.env.local` (`VITE_API_URL`, `WEB_PORT`) e `CORS_ORIGIN` no `api/.env` | o front da cópia A só fala com a API da cópia A |

Se a porta guardada estiver ocupada por outro programa na próxima subida, o `up` escolhe outra, regrava o estado e
imprime os endereços novos. A porta 5432 nunca é usada (muita máquina já tem um Postgres nela).

Worktree nova: `git worktree add ../outra-copia && cd ../outra-copia && npm run up`.

## Comandos de apoio

- `npm run status`: endereços, banco, pasta de anexos e situação de cada processo desta cópia.
- `npm run blackbox`: roda a suíte `blackbox/` contra a API desta cópia (precisa do `up`). Aceita arquivo:
  `npm run blackbox -- tests/auth.test.ts`.
- Logs: `.balcao/logs/api.log`, `.balcao/logs/worker.log`, `.balcao/logs/web.log`.
- Banco: `docker exec -it <container do status> psql -U balcao -d <banco do status>`.

## O que fica em `.balcao/` (ignorado pelo git)

`estado.json` (portas, banco, projeto do Docker), `pids/`, `logs/`, `anexos/` e os carimbos do `npm ci`.

## Problemas comuns

- "O Docker não está rodando": inicie o Docker e rode `npm run up` de novo.
- "O Docker não consegue ler a pasta desta cópia": o Docker instalado via snap (Ubuntu) só enxerga a sua home, e o
  Docker Desktop só as pastas compartilhadas nas configurações dele. Clone o repositório dentro da sua home. O `up`
  confere isso antes de instalar qualquer coisa.
- Algum serviço não subiu: o `up` mostra o fim do log; o log inteiro está em `.balcao/logs/`. Corrija e rode `up` de novo.
- Front em branco com erro de `VITE_API_URL`: o `web/.env.local` sumiu. Rode `npm run up`.
- Chamado parado em "Em triagem": veja `npm run status` e `.balcao/logs/worker.log`.
- Testes de integração (`api/test/integration/`, fora dos gates): `npm run test:integracao`, com a cópia no ar. Ele cria
  e migra um banco de teste desta cópia (`<banco>_test`, no mesmo Postgres) e roda os testes contra ele; os testes
  apagam os dados desse banco, nunca os do banco da aplicação.
