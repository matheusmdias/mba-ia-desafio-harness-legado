import { spawnSync } from 'node:child_process'

// Roda e captura a saída (para mostrar só quando der erro).
export function capture(command, args, options = {}) {
  const res = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options })
  return { code: res.status ?? -1, stdout: res.stdout ?? '', stderr: (res.stderr ?? '') + (res.error ? String(res.error) : '') }
}

// Roda mostrando a saída no terminal.
export function stream(command, args, options = {}) {
  const res = spawnSync(command, args, { stdio: 'inherit', ...options })
  return res.status ?? -1
}

export class StepError extends Error {
  constructor(message, output = '') {
    super(message)
    this.output = output
  }
}

export function must(res, message) {
  if (res.code !== 0) throw new StepError(message, `${res.stdout}\n${res.stderr}`.trim())
  return res
}

export function tail(text, lines = 25) {
  return String(text).trim().split('\n').slice(-lines).join('\n')
}
