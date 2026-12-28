#!/usr/bin/env node
// npm run down: derruba tudo que o `npm run up` DESTA cópia iniciou (front, worker, API e o container
// do Postgres). Outras cópias não são tocadas. Os dados ficam no volume para a próxima subida;
// `npm run down -- --apagar-dados` apaga também o volume do banco e a pasta de anexos.
import fs from 'node:fs'
import { copyIdentity, readState, ROOT, UPLOAD_DIR } from './lib/copy.mjs'
import { compose, dbContainer, dockerAvailable } from './lib/docker.mjs'
import { SERVICES, stopService } from './lib/processes.mjs'

const purge = process.argv.includes('--apagar-dados')
const identity = copyIdentity()
const state = readState()
console.log(`Balcão: derrubando a cópia "${identity.name}" (${ROOT})`)

for (const name of [...SERVICES].reverse()) {
  console.log(`  ${name}: ${(await stopService(name)) ? 'parado' : 'não estava no ar'}`)
}

if (!dockerAvailable()) {
  console.log('  Docker indisponível: o container do banco não foi verificado')
} else {
  const db = dbContainer(identity)
  if (db.id || purge) {
    const dc = compose(identity, { dbPort: state?.ports?.db, dbName: state?.banco })
    const res = dc.capture(['down', ...(purge ? ['-v'] : [])])
    console.log(res.code === 0 ? `  banco: container ${identity.project}-db-1 removido${purge ? ' junto com o volume' : ' (dados mantidos no volume)'}` : `  banco: docker compose down falhou\n${res.stderr}`)
    if (res.code !== 0) process.exitCode = 1
  } else {
    console.log('  banco: nenhum container desta cópia')
  }
}

if (purge) {
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true })
  console.log(`  anexos: ${UPLOAD_DIR} apagada`)
}
console.log('Pronto. Para subir de novo: npm run up')
