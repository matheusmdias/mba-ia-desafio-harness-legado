// Escolha de portas livres. Nada de porta fixa: cada cópia ganha um bloco próprio
// (derivado do caminho dela) e o estado guarda as portas para a próxima subida.
import net from 'node:net'
import { capture } from './run.mjs'

function canBind(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.unref()
    server.once('error', (err) => resolve(err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT'))
    server.listen({ port, host }, () => server.close(() => resolve(true)))
  })
}

// Livre = dá para escutar em todas as interfaces que a API, o Vite e o Docker usam.
export async function isPortFree(port) {
  for (const host of ['127.0.0.1', '0.0.0.0', '::1', '::']) {
    if (!(await canBind(port, host))) return false
  }
  return true
}

// Portas publicadas por qualquer container (mesmo quando o Docker não deixa processo escutando nelas).
export function dockerPublishedPorts() {
  const res = capture('docker', ['ps', '--format', '{{.Ports}}'])
  const ports = new Set()
  if (res.code !== 0) return ports
  for (const match of res.stdout.matchAll(/:(\d+)->/g)) ports.add(Number(match[1]))
  return ports
}

export async function pickPort(preferred, taken) {
  for (let port = preferred; port < preferred + 2000 && port < 65535; port++) {
    if (taken.has(port)) continue
    if (await isPortFree(port)) return port
  }
  throw new Error(`nenhuma porta livre a partir de ${preferred}`)
}

// Bloco preferido da cópia: 20000-29975, de 25 em 25, a partir do hash do caminho.
export function preferredBase(hash) {
  return 20000 + (parseInt(hash, 16) % 400) * 25
}
