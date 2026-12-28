#!/usr/bin/env node
// npm run blackbox: roda a suíte caixa-preta (blackbox/) contra a API DESTA cópia.
// Precisa da cópia no ar (npm run up). Repassa argumentos ao vitest: npm run blackbox -- tests/auth.test.ts
import fs from 'node:fs'
import path from 'node:path'
import { readState, ROOT } from './lib/copy.mjs'
import { capture, stream } from './lib/run.mjs'

const state = readState()
if (!state) {
  console.error('Esta cópia ainda não subiu. Rode: npm run up')
  process.exit(1)
}
const dir = path.join(ROOT, 'blackbox')
if (!fs.existsSync(path.join(dir, 'node_modules'))) {
  const res = capture('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir })
  if (res.code !== 0) {
    console.error(`npm ci falhou em blackbox/:\n${res.stdout}\n${res.stderr}`)
    process.exit(1)
  }
}
const apiUrl = `http://localhost:${state.ports.api}`
console.log(`Caixa-preta contra ${apiUrl}`)
process.exit(stream('npm', ['test', '--', ...process.argv.slice(2)], { cwd: dir, env: { ...process.env, API_URL: apiUrl } }))
