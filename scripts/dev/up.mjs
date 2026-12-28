#!/usr/bin/env node
// npm run up: sobe o Balcão inteiro DESTA cópia (Postgres, migrations, seed, API, worker e front)
// e informa os endereços, o banco e a pasta de anexos.
// Pode rodar de novo sem derrubar: reaproveita portas e banco, a seed não duplica nada e
// os processos desta cópia são reiniciados. Outras cópias (worktrees) não são tocadas.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { copyIdentity, databaseUrl, readState, ROOT, STATE_DIR, UPLOAD_DIR, writeState } from './lib/copy.mjs'
import { compose, composeProblem, dbContainer, dockerAvailable } from './lib/docker.mjs'
import { readEnvValue, upsertEnvFile } from './lib/envfile.mjs'
import { dockerPublishedPorts, isPortFree, pickPort, preferredBase } from './lib/ports.mjs'
import { logFile, packageBin, SERVICES, serviceStatus, startService, stopService } from './lib/processes.mjs'
import { capture, must, StepError, tail } from './lib/run.mjs'

const API_DIR = path.join(ROOT, 'api')
const WEB_DIR = path.join(ROOT, 'web')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const STEPS = 8
let step = 0
const title = (text) => console.log(`\n[${++step}/${STEPS}] ${text}`)

function checkPrerequisites(identity) {
  const major = Number(process.versions.node.split('.')[0])
  if (major < 22) throw new StepError(`Node ${process.versions.node} é antigo demais: use o Node LTS (22 ou mais novo).`)
  if (!dockerAvailable()) throw new StepError('O Docker não está rodando (ou não está instalado). Inicie o Docker e rode `npm run up` de novo.')
  const problem = composeProblem(identity)
  if (problem) throw new StepError(problem)
}

function installDependencies() {
  for (const [name, label, dir] of [
    ['raiz', 'raiz (ferramentas dos gates)', ROOT],
    ['api', 'api', API_DIR],
    ['web', 'web', WEB_DIR],
  ]) {
    const lockHash = crypto.createHash('sha1').update(fs.readFileSync(path.join(dir, 'package-lock.json'))).digest('hex')
    const stamp = path.join(STATE_DIR, `npm-${name}.sha1`)
    const installed = fs.existsSync(path.join(dir, 'node_modules', '.package-lock.json'))
    const stamped = fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8').trim() === lockHash
    if (installed && stamped) {
      console.log(`  ${label}: em dia`)
      continue
    }
    console.log(`  ${label}: npm ci (respeita o package-lock.json; nunca use npm install aqui)`)
    must(capture('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir }), `npm ci falhou em ${label}`)
    fs.mkdirSync(STATE_DIR, { recursive: true })
    fs.writeFileSync(stamp, `${lockHash}\n`)
  }
  must(capture(process.execPath, [packageBin(API_DIR, 'prisma'), 'generate'], { cwd: API_DIR }), 'prisma generate falhou')
  console.log('  Prisma Client gerado')
}

async function choosePorts(identity) {
  const previous = readState()
  const db = dbContainer(identity)
  const published = dockerPublishedPorts()
  const base = preferredBase(identity.hash)
  const keep = async (port, taken) => Number.isInteger(port) && !taken.has(port) && (await isPortFree(port))

  let dbPort
  if (db.running && db.port) {
    dbPort = db.port
    published.delete(dbPort)
  } else {
    dbPort = (await keep(previous?.ports?.db, published)) ? previous.ports.db : await pickPort(base + 2, published)
  }
  const taken = new Set([...published, dbPort])
  const apiPort = (await keep(previous?.ports?.api, taken)) ? previous.ports.api : await pickPort(base, taken)
  taken.add(apiPort)
  const webPort = (await keep(previous?.ports?.web, taken)) ? previous.ports.web : await pickPort(base + 1, taken)

  const state = {
    copia: identity.name,
    id: identity.id,
    raiz: ROOT,
    projetoDocker: identity.project,
    banco: identity.dbName,
    ports: { api: apiPort, web: webPort, db: dbPort },
    pastaDeAnexos: UPLOAD_DIR,
  }
  console.log(`  API ${apiPort}, front ${webPort}, Postgres ${dbPort}${previous ? ' (portas desta cópia guardadas em .balcao/estado.json)' : ''}`)
  return state
}

function writeEnvFiles(state) {
  upsertEnvFile(
    path.join(API_DIR, '.env'),
    {
      DATABASE_URL: databaseUrl(state.ports.db, state.banco),
      DATABASE_URL_TEST: databaseUrl(state.ports.db, `${state.banco}_test`),
      PORT: state.ports.api,
      CORS_ORIGIN: `http://localhost:${state.ports.web}`,
      UPLOAD_DIR: state.pastaDeAnexos,
    },
    { template: path.join(API_DIR, '.env.example') },
  )
  upsertEnvFile(
    path.join(WEB_DIR, '.env.local'),
    { VITE_API_URL: `http://localhost:${state.ports.api}`, WEB_PORT: state.ports.web },
    { header: '# Gerado pelo `npm run up`: endereços desta cópia. Não versionar.' },
  )
  fs.mkdirSync(state.pastaDeAnexos, { recursive: true })
  console.log('  api/.env e web/.env.local atualizados')
}

async function startDatabase(identity, state) {
  const dc = compose(identity, { dbPort: state.ports.db, dbName: state.banco })
  const up = dc.capture(['up', '-d', '--remove-orphans', 'db'])
  if (up.code !== 0) throw new StepError('docker compose up falhou', `${up.stdout}\n${up.stderr}`)
  let ready = null
  for (let i = 0; i < 90; i++) {
    ready = dc.capture(['exec', '-T', 'db', 'pg_isready', '-h', '127.0.0.1', '-U', 'balcao', '-d', 'postgres'])
    if (ready.code === 0) break
    await sleep(1000)
  }
  if (ready?.code !== 0) throw new StepError('o Postgres não ficou pronto em 90 s', `${ready?.stdout}\n${ready?.stderr}`)
  const exists = dc.capture(['exec', '-T', 'db', 'psql', '-U', 'balcao', '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname = '${state.banco}'`])
  if (exists.stdout.trim() !== '1') must(dc.capture(['exec', '-T', 'db', 'createdb', '-U', 'balcao', state.banco]), `não consegui criar o banco ${state.banco}`)
  console.log(`  container ${identity.project}-db-1 pronto em 127.0.0.1:${state.ports.db}, banco ${state.banco}`)
}

function childEnv(state) {
  return {
    ...process.env,
    DATABASE_URL: databaseUrl(state.ports.db, state.banco),
    PORT: String(state.ports.api),
    CORS_ORIGIN: `http://localhost:${state.ports.web}`,
    UPLOAD_DIR: state.pastaDeAnexos,
    VITE_API_URL: `http://localhost:${state.ports.api}`,
    WEB_PORT: String(state.ports.web),
  }
}

function migrateAndSeed(state) {
  const env = childEnv(state)
  must(capture(process.execPath, [packageBin(API_DIR, 'prisma'), 'migrate', 'deploy'], { cwd: API_DIR, env }), 'prisma migrate deploy falhou')
  console.log('  migrations aplicadas')
  const seed = must(capture(process.execPath, [packageBin(API_DIR, 'tsx'), 'prisma/seed.ts'], { cwd: API_DIR, env }), 'a seed falhou')
  console.log(`  ${seed.stdout.trim().split('\n').at(-1)}`)
}

function startProcesses(state) {
  const env = childEnv(state)
  const tsx = packageBin(API_DIR, 'tsx')
  const envFile = `--env-file=${path.join(API_DIR, '.env')}`
  return {
    api: startService('api', { cwd: API_DIR, env, args: [tsx, 'watch', '--clear-screen=false', envFile, 'src/main.ts'] }),
    worker: startService('worker', { cwd: API_DIR, env, args: [tsx, 'watch', '--clear-screen=false', envFile, 'src/jobs/triage-worker.ts'] }),
    web: startService('web', { cwd: WEB_DIR, env, args: [packageBin(WEB_DIR, 'vite'), '--port', String(state.ports.web), '--strictPort'] }),
  }
}

async function waitFor(name, check, seconds) {
  for (let i = 0; i < seconds * 2; i++) {
    if (await check()) return
    if (!serviceStatus(name).running) break
    await sleep(500)
  }
  const log = fs.existsSync(logFile(name)) ? fs.readFileSync(logFile(name), 'utf8') : ''
  throw new StepError(`${name} não subiu (log em ${path.relative(ROOT, logFile(name))})`, tail(log))
}

const httpOk = (url) => () =>
  fetch(url, { signal: AbortSignal.timeout(2000) })
    .then((res) => res.ok)
    .catch(() => false)

async function waitForServices(state) {
  await waitFor('api', httpOk(`http://127.0.0.1:${state.ports.api}/api/health`), 90)
  console.log(`  API respondendo em http://localhost:${state.ports.api}/api/health`)
  await waitFor('worker', () => fs.readFileSync(logFile('worker'), 'utf8').includes('worker de triagem rodando'), 60)
  console.log('  worker de triagem rodando')
  await waitFor('web', httpOk(`http://localhost:${state.ports.web}/`), 90)
  const served = await fetch(`http://localhost:${state.ports.web}/src/config/env.ts`)
    .then((res) => res.text())
    .catch(() => '')
  if (!served.includes(`http://localhost:${state.ports.api}`)) {
    throw new StepError('o front subiu, mas não está apontando para a API desta cópia (confira web/.env.local)')
  }
  console.log(`  front respondendo em http://localhost:${state.ports.web} e falando com a API ${state.ports.api}`)
}

function installGitHook() {
  if (capture('git', ['rev-parse', '--is-inside-work-tree'], { cwd: ROOT }).code !== 0) {
    console.log('  esta pasta não é um repositório git: hook não instalado')
    return
  }
  const current = capture('git', ['config', '--get', 'core.hooksPath'], { cwd: ROOT }).stdout.trim()
  if (current !== '.githooks') must(capture('git', ['config', 'core.hooksPath', '.githooks'], { cwd: ROOT }), 'não consegui ativar o hook')
  fs.chmodSync(path.join(ROOT, '.githooks', 'pre-commit'), 0o755)
  console.log('  hook ativo: .githooks/pre-commit roda os gates de tipo e lint (G1, G2) antes de cada commit')
}

function printSummary(identity, state, pids) {
  const aiMode = readEnvValue(path.join(API_DIR, '.env'), 'AI_MODE') === 'openai' ? 'openai' : 'fake (sem chave)'
  const rel = (p) => path.relative(ROOT, p) || '.'
  console.log(`
Balcão no ar: cópia "${identity.name}" (${ROOT})
  Front:            http://localhost:${state.ports.web}
  API:              http://localhost:${state.ports.api}   (saúde: http://localhost:${state.ports.api}/api/health)
  Banco:            ${state.banco}   (Postgres em 127.0.0.1:${state.ports.db}, container ${identity.project}-db-1)
  Pasta de anexos:  ${state.pastaDeAnexos}
  Worker:           rodando (pid ${pids.worker}), IA ${aiMode}
  Logs:             ${rel(path.join(STATE_DIR, 'logs'))}/{api,worker,web}.log
  Contas da seed:   admin@balcao.dev / Admin@123, agente@balcao.dev / Agente@123, cliente@balcao.dev / Cliente@123

Derrubar esta cópia: npm run down    Situação: npm run status    Caixa-preta nesta cópia: npm run blackbox`)
}

async function main() {
  const identity = copyIdentity()
  checkPrerequisites(identity)
  console.log(`Balcão: subindo a cópia "${identity.name}" (${ROOT})`)

  title('Parando os processos desta cópia que estiverem no ar (subir de novo reinicia)')
  let stopped = 0
  for (const name of [...SERVICES].reverse()) if (await stopService(name)) stopped++
  console.log(stopped ? `  ${stopped} processo(s) parado(s)` : '  nenhum processo no ar')

  title('Dependências')
  installDependencies()

  title('Portas desta cópia')
  const state = await choosePorts(identity)
  writeState(state)

  title('Configuração desta cópia')
  writeEnvFiles(state)

  title('Postgres desta cópia (Docker)')
  await startDatabase(identity, state)

  title('Migrations e seed (idempotente)')
  migrateAndSeed(state)

  title('API, worker e front')
  const pids = startProcesses(state)
  await waitForServices(state)

  title('Hook de pre-commit')
  installGitHook()

  printSummary(identity, state, pids)
}

main().catch((err) => {
  console.error(`\nA subida falhou: ${err.message}`)
  if (err.output) console.error(`\n${tail(err.output, 30)}`)
  if (!(err instanceof StepError)) console.error(err.stack)
  console.error('\nCorrija e rode `npm run up` de novo (não precisa derrubar antes). Para desfazer tudo: npm run down')
  process.exit(1)
})
