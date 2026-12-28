#!/usr/bin/env node
// npm run status: mostra o que está no ar nesta cópia e onde.
import { copyIdentity, readState, ROOT } from './lib/copy.mjs'
import { dbContainer, dockerAvailable } from './lib/docker.mjs'
import { SERVICES, serviceStatus } from './lib/processes.mjs'

const identity = copyIdentity()
const state = readState()
console.log(`Cópia "${identity.name}" (${ROOT})`)
if (!state) {
  console.log('  Nunca subiu por aqui. Rode: npm run up')
  process.exit(0)
}
const health = await fetch(`http://127.0.0.1:${state.ports.api}/api/health`, { signal: AbortSignal.timeout(2000) })
  .then((res) => `${res.status}`)
  .catch(() => 'sem resposta')
const db = dockerAvailable() ? dbContainer(identity) : null
console.log(`  Front:            http://localhost:${state.ports.web}`)
console.log(`  API:              http://localhost:${state.ports.api}  (health: ${health})`)
console.log(`  Banco:            ${state.banco} em 127.0.0.1:${state.ports.db}  (container: ${db ? (db.running ? 'rodando' : db.id ? 'parado' : 'não existe') : 'Docker indisponível'})`)
console.log(`  Pasta de anexos:  ${state.pastaDeAnexos}`)
for (const name of SERVICES) {
  const s = serviceStatus(name)
  console.log(`  ${name.padEnd(16)}  ${s.running ? `rodando (pid ${s.pid})` : 'parado'}`)
}
