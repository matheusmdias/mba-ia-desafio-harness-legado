// Identidade e estado de UMA cópia do Balcão (um clone ou uma worktree).
// A identidade sai do caminho absoluto da cópia, então duas worktrees do mesmo repositório
// nunca dividem nome de projeto do Docker, banco, portas, anexos ou processos.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const STATE_DIR = path.join(ROOT, '.balcao')
export const LOG_DIR = path.join(STATE_DIR, 'logs')
export const PID_DIR = path.join(STATE_DIR, 'pids')
export const UPLOAD_DIR = path.join(STATE_DIR, 'anexos')
const STATE_FILE = path.join(STATE_DIR, 'estado.json')

export function copyIdentity() {
  const real = fs.realpathSync(ROOT)
  const hash = crypto.createHash('sha1').update(real).digest('hex').slice(0, 6)
  const slug =
    path
      .basename(real)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'copia'
  return {
    name: path.basename(real),
    id: `${slug}-${hash}`,
    project: `balcao-${slug}-${hash}`,
    dbName: `balcao_${slug.replace(/-/g, '_')}_${hash}`,
    hash,
  }
}

export function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
  } catch {
    return null
  }
}

export function writeState(state) {
  fs.mkdirSync(STATE_DIR, { recursive: true })
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`)
}

export function databaseUrl(port, dbName) {
  return `postgresql://balcao:balcao@127.0.0.1:${port}/${dbName}`
}
