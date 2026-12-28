// Postgres de cada cópia: um projeto do Docker Compose por cópia (container, volume e rede próprios),
// publicado só em 127.0.0.1 numa porta escolhida pelo `npm run up` (nunca a 5432).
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
