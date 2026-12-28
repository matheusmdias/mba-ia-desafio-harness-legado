#!/usr/bin/env node
// npm run test:integracao: roda os testes de integração da API (api/test/integration/) contra um banco de teste
// DESTA cópia (<banco>_test, no Postgres da cópia), criado e migrado aqui. Precisa da cópia no ar (npm run up).
// Os testes apagam os dados do banco de teste; o banco da aplicação não é tocado.
import path from 'node:path'
import { copyIdentity, databaseUrl, readState, ROOT } from './lib/copy.mjs'
import { compose, dbContainer } from './lib/docker.mjs'
import { packageBin } from './lib/processes.mjs'
import { capture, stream } from './lib/run.mjs'

const identity = copyIdentity()
const state = readState()
if (!state || !dbContainer(identity).running) {
  console.error('O Postgres desta cópia não está no ar. Rode: npm run up')
  process.exit(1)
}

const testDb = `${state.banco}_test`
const dc = compose(identity, { dbPort: state.ports.db, dbName: state.banco })
const exists = dc.capture(['exec', '-T', 'db', 'psql', '-U', 'balcao', '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname = '${testDb}'`])
if (exists.stdout.trim() !== '1') {
  const created = dc.capture(['exec', '-T', 'db', 'createdb', '-U', 'balcao', testDb])
  if (created.code !== 0) {
    console.error(`Não consegui criar o banco ${testDb}:\n${created.stderr}`)
    process.exit(1)
  }
}

const apiDir = path.join(ROOT, 'api')
const url = databaseUrl(state.ports.db, testDb)
const env = { ...process.env, DATABASE_URL: url, DATABASE_URL_TEST: url }
const migrate = capture(process.execPath, [packageBin(apiDir, 'prisma'), 'migrate', 'deploy'], { cwd: apiDir, env })
if (migrate.code !== 0) {
  console.error(`prisma migrate deploy falhou no banco de teste:\n${migrate.stdout}\n${migrate.stderr}`)
  process.exit(1)
}

console.log(`Testes de integração contra o banco ${testDb} (127.0.0.1:${state.ports.db})`)
process.exit(stream('npm', ['run', 'test:integration'], { cwd: apiDir, env }))
