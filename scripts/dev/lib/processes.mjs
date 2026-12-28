// API, worker e front rodam como processos destacados (grupo próprio), com PID e log em .balcao/.
// Parar = matar o grupo inteiro, e só se o processo for mesmo desta cópia (a linha de comando
// tem o caminho absoluto da cópia), para nunca derrubar o processo de outra worktree.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { LOG_DIR, PID_DIR, ROOT } from './copy.mjs'
import { capture } from './run.mjs'

export const SERVICES = ['api', 'worker', 'web']

const pidFile = (name) => path.join(PID_DIR, `${name}.pid`)
export const logFile = (name) => path.join(LOG_DIR, `${name}.log`)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function readPid(name) {
  try {
    const pid = Number(fs.readFileSync(pidFile(name), 'utf8').trim())
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

function groupAlive(pid) {
  try {
    process.kill(-pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

function belongsToThisCopy(pid) {
  const res = capture('ps', ['-ww', '-o', 'command=', '-p', String(pid)])
  return res.code === 0 && res.stdout.includes(`${ROOT}${path.sep}`)
}

export function serviceStatus(name) {
  const pid = readPid(name)
  if (!pid) return { pid: null, running: false }
  return { pid, running: groupAlive(pid) && belongsToThisCopy(pid) }
}

export function startService(name, { cwd, args, env }) {
  fs.mkdirSync(LOG_DIR, { recursive: true })
  fs.mkdirSync(PID_DIR, { recursive: true })
  const out = fs.openSync(logFile(name), 'w')
  const child = spawn(process.execPath, args, { cwd, env, detached: true, stdio: ['ignore', out, out] })
  child.unref()
  fs.closeSync(out)
  fs.writeFileSync(pidFile(name), `${child.pid}\n`)
  return child.pid
}

export async function stopService(name) {
  const pid = readPid(name)
  if (!pid) return false
  let stopped = false
  if (groupAlive(pid) && belongsToThisCopy(pid)) {
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      // o grupo pode ter acabado entre a checagem e o sinal
    }
    for (let i = 0; i < 50 && groupAlive(pid); i++) await sleep(100)
    if (groupAlive(pid)) {
      try {
        process.kill(-pid, 'SIGKILL')
      } catch {
        // idem
      }
    }
    stopped = true
  }
  fs.rmSync(pidFile(name), { force: true })
  return stopped
}

// Caminho absoluto do executável de um pacote instalado (campo "bin" do package.json dele).
export function packageBin(pkgDir, pkgName, binName = pkgName) {
  const manifest = JSON.parse(fs.readFileSync(path.join(pkgDir, 'node_modules', pkgName, 'package.json'), 'utf8'))
  const rel = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin[binName]
  return path.join(pkgDir, 'node_modules', pkgName, rel)
}
