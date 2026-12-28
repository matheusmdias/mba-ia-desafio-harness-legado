// Postgres de cada cópia: um projeto do Docker Compose por cópia (container, volume e rede próprios),
// publicado só em 127.0.0.1 numa porta escolhida pelo `npm run up` (nunca a 5432).
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './copy.mjs'
import { capture, stream } from './run.mjs'

export function dockerAvailable() {
  const res = capture('docker', ['info', '--format', '{{.ServerVersion}}'])
  return res.code === 0
}

export function compose(identity, { dbPort, dbName }) {
  const env = { ...process.env, DB_PORT: String(dbPort ?? 0), DB_NAME: dbName ?? identity.dbName }
  const base = ['compose', '-p', identity.project, '-f', path.join(ROOT, 'docker-compose.yml')]
  return {
    capture: (args) => capture('docker', [...base, ...args], { env, cwd: ROOT }),
    stream: (args) => stream('docker', [...base, ...args], { env, cwd: ROOT }),
  }
}

// O compose consegue ler o docker-compose.yml desta pasta? Docker instalado via snap (Ubuntu) só enxerga a home
// do usuário, e o Docker Desktop só as pastas compartilhadas: fora delas o compose diz que o arquivo "não existe"
// (mesmo existindo), um erro que não aponta a causa. Devolve null se está tudo certo, ou a explicação.
export function composeProblem(identity) {
  const res = compose(identity, { dbPort: 1 }).capture(['config', '--quiet'])
  if (res.code === 0) return null
  const output = `${res.stdout}\n${res.stderr}`.trim()
  if (/no such file or directory|no configuration file provided/i.test(output) && fs.existsSync(path.join(ROOT, 'docker-compose.yml'))) {
    return (
      `o Docker não consegue ler a pasta desta cópia (${ROOT}). Docker instalado via snap só enxerga a sua home e o ` +
      'Docker Desktop só as pastas compartilhadas nas configurações dele. Clone o repositório dentro da sua home e rode ' +
      `npm run up lá. Erro do Docker: ${output}`
    )
  }
  return `docker compose não aceitou o docker-compose.yml: ${output}`
}

// Estado do container do banco desta cópia: { id, running, port }.
export function dbContainer(identity) {
  const ids = compose(identity, {}).capture(['ps', '-a', '-q', 'db'])
  const id = ids.code === 0 ? ids.stdout.trim().split('\n')[0] : ''
  if (!id) return { id: null, running: false, port: null }
  const running = capture('docker', ['inspect', '-f', '{{.State.Running}}', id]).stdout.trim() === 'true'
  const mapped = capture('docker', ['port', id, '5432/tcp'])
  const port = mapped.code === 0 ? Number(mapped.stdout.match(/:(\d+)\s*$/m)?.[1]) || null : null
  return { id, running, port }
}
