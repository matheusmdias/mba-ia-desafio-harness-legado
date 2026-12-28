import { spawn } from 'node:child_process'

// Roda um processo e devolve código de saída, stdout e stderr. Nunca rejeita: falha de execução
// vira código -1, para que o chamador trate como "ferramenta não rodou" (e não como "passou").
export function exec(command, args, { cwd, timeoutMs = 300_000, env = {} } = {}) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let child
    try {
      child = spawn(command, args, {
        cwd,
        env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', CI: process.env.CI ?? '1', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (err) {
      resolve({ code: -1, stdout, stderr: String(err) })
      return
    }
    const timer = setTimeout(() => {
      stderr += `\n(tempo esgotado depois de ${timeoutMs / 1000}s)`
      child.kill('SIGKILL')
    }, timeoutMs)
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, stderr: `${stderr}\n${err}` })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? -1, stdout, stderr })
    })
  })
}
