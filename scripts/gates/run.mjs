#!/usr/bin/env node
// Gates do Balcão.
//   npm run gates                 roda todas as regras
//   npm run gates -- G1 G2        roda só as regras pedidas (o hook de pre-commit usa isso)
//   npm run gates -- --regras     lista as regras e a ferramenta de cada uma
//
// Roda todas as verificações, mesmo quando uma falha, e termina com uma linha por violação:
//   <regra> <arquivo> [dependência ou símbolo]  (detalhe)
// Sai com código 1 se houver qualquer violação (ou se alguma ferramenta não rodar).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkDocs } from './checks/docs-rules.mjs'
import { exec } from './lib/exec.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const RULES = [
  { id: 'G1', title: 'zero erro de tipo em api/ e web/', tool: 'tsc --noEmit (api e web)' },
  { id: 'G2', title: 'lint sem erro e sem aviso em api/ e web/ (sem uso, any explícito, supressões)', tool: 'eslint --max-warnings 0' },
  { id: 'G3', title: 'testes unitários da API (api/src/**/*.test.ts) passam', tool: 'vitest run' },
  { id: 'G4', title: 'api/src/http/ não importa @prisma/client nem api/src/repositories/', tool: 'dependency-cruiser' },
  { id: 'G5', title: 'process.env só em api/src/config/; import.meta.env só em web/src/config/', tool: 'scanner AST (scripts/gates/checks/source-rules.mjs)' },
  { id: 'G6', title: 'api/src/services/ não importa express, multer nem api/src/http/ (nem só tipo)', tool: 'dependency-cruiser' },
  { id: 'G7', title: 'o pacote openai só é importado em api/src/integrations/', tool: 'dependency-cruiser' },
  { id: 'G8', title: 'nada em web/ importa arquivos de api/ (nem só tipo)', tool: 'dependency-cruiser' },
  { id: 'G9', title: 'nenhum import circular em api/src/ e web/src/', tool: 'dependency-cruiser' },
  { id: 'G10', title: 'nenhum arquivo, export (inclusive de tipo) ou dependência sem uso em api/ e web/', tool: 'knip --no-suppressions' },
  { id: 'B1', title: 'endereço fixo (URL, localhost, /tmp, porta literal) só em config/', tool: 'scanner AST (scripts/gates/checks/source-rules.mjs)' },
  { id: 'B2', title: 'Prisma só é usado dentro de api/src/repositories/', tool: 'dependency-cruiser' },
  { id: 'B3', title: 'o front só faz chamada HTTP dentro de web/src/api/', tool: 'eslint' },
  { id: 'B4', title: 'AGENTS.md, CLAUDE.md, README.md e docs/ só citam caminho, link e script npm que existem', tool: 'verificador próprio (scripts/gates/checks/docs-rules.mjs)' },
]
const RULE_ORDER = new Map(RULES.map((r, i) => [r.id, i]))

const CHECKS = [
  { name: 'tsc api', rules: ['G1'], target: 'api/tsconfig.json', run: () => tsc('api') },
  { name: 'tsc web', rules: ['G1'], target: 'web/tsconfig.json', run: () => tsc('web') },
  { name: 'eslint', rules: ['G2', 'B3'], target: 'eslint.config.mjs', run: eslint },
  { name: 'vitest api', rules: ['G3'], target: 'api/vitest.config.mts', run: vitest },
  { name: 'dependency-cruiser', rules: ['G4', 'G6', 'G7', 'G8', 'G9', 'B2'], target: '.dependency-cruiser.cjs', run: depcruise },
  { name: 'scanner de fonte', rules: ['G5', 'B1'], target: 'scripts/gates/checks/source-rules.mjs', run: sourceRules },
  { name: 'knip api', rules: ['G10'], target: 'api/knip.json', run: () => knip('api') },
  { name: 'knip web', rules: ['G10'], target: 'web/knip.json', run: () => knip('web') },
  { name: 'documentação', rules: ['B4'], target: 'scripts/gates/checks/docs-rules.mjs', run: docsRules },
]

const rel = (abs) => path.relative(ROOT, abs).split(path.sep).join('/')
const bin = (...parts) => path.join(ROOT, ...parts)
const clip = (text, max = 160) => {
  const oneLine = String(text).replace(/\s+/g, ' ').trim()
  return oneLine.length > max ? `${oneLine.slice(0, max - 3)}...` : oneLine
}
const lastLines = (text, n = 8) => String(text).trim().split('\n').slice(-n).join(' | ')

function parseJson(text) {
  const start = text.indexOf(text.trimStart().startsWith('[') ? '[' : '{')
  return JSON.parse(text.slice(start))
}

// G1 ---------------------------------------------------------------------------------------------
async function tsc(pkg) {
  const res = await exec(process.execPath, [bin(pkg, 'node_modules/typescript/bin/tsc'), '--noEmit', '-p', 'tsconfig.json', '--pretty', 'false'], {
    cwd: bin(pkg),
  })
  const violations = []
  for (const line of res.stdout.split('\n')) {
    const located = line.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/)
    if (located) {
      const [, file, row, col, code, message] = located
      violations.push({ rule: 'G1', file: `${pkg}/${file.split(path.sep).join('/')}`, detail: `${row}:${col} ${code} ${message}` })
      continue
    }
    const global = line.match(/^error (TS\d+): (.*)$/)
    if (global) violations.push({ rule: 'G1', file: `${pkg}/tsconfig.json`, detail: `${global[1]} ${global[2]}` })
  }
  if (res.code !== 0 && violations.length === 0) {
    return { error: `tsc saiu com código ${res.code}: ${lastLines(res.stdout + res.stderr)}` }
  }
  return { violations }
}

// G2 e B3 ----------------------------------------------------------------------------------------
// Mensagem de regra própria no ESLint termina com "(regra-bN)" (ver eslint.config.mjs). O ESLint põe o texto dele
// antes da mensagem ("Unexpected use of 'fetch'. ..."), então o marcador é procurado em qualquer posição.
const OWN_RULE_MARKER = /\s*\(regra-(b\d+)\)/i

async function eslint() {
  const res = await exec(process.execPath, [bin('node_modules/eslint/bin/eslint.js'), '--format', 'json', '--max-warnings', '0', 'api', 'web'])
  let results
  try {
    results = parseJson(res.stdout)
  } catch {
    return { error: `eslint não rodou (código ${res.code}): ${lastLines(res.stderr || res.stdout)}` }
  }
  const violations = []
  for (const result of results) {
    for (const msg of result.messages) {
      const own = msg.message.match(OWN_RULE_MARKER)
      violations.push({
        rule: own ? own[1].toUpperCase() : 'G2',
        file: rel(result.filePath),
        detail: `${msg.line ?? 0}:${msg.column ?? 0} ${msg.severity === 1 ? 'aviso' : 'erro'} ${msg.ruleId ?? 'eslint'}: ${own ? msg.message.replace(OWN_RULE_MARKER, '') : msg.message}`,
      })
    }
  }
  if (res.code !== 0 && violations.length === 0) {
    return { error: `eslint saiu com código ${res.code}: ${lastLines(res.stderr || res.stdout)}` }
  }
  return { violations }
}

// G3 ---------------------------------------------------------------------------------------------
async function vitest() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'balcao-gates-')), 'vitest.json')
  const res = await exec(process.execPath, [bin('api/node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile=${out}`], {
    cwd: bin('api'),
  })
  let report
  try {
    report = JSON.parse(fs.readFileSync(out, 'utf8'))
  } catch {
    return { error: `vitest não rodou (código ${res.code}): ${lastLines(res.stderr || res.stdout)}` }
  } finally {
    fs.rmSync(path.dirname(out), { recursive: true, force: true })
  }
  const violations = []
  for (const file of report.testResults ?? []) {
    if (file.status === 'passed') continue
    const failed = (file.assertionResults ?? []).filter((a) => a.status === 'failed')
    const detail = failed.length
      ? failed.map((a) => `${a.fullName}: ${clip(a.failureMessages?.[0] ?? '', 120)}`).join(' ; ')
      : clip(file.message || 'o arquivo de teste não carregou')
    violations.push({ rule: 'G3', file: rel(file.name), detail })
  }
  if (res.code !== 0 && violations.length === 0) {
    const reason = report.numTotalTests === 0 ? 'nenhum teste encontrado' : `vitest saiu com código ${res.code}`
    return { error: `${reason}: ${lastLines(res.stderr || res.stdout)}` }
  }
  return { violations }
}

// G4, G6, G7, G8, G9 e B2 ------------------------------------------------------------------------
async function depcruise() {
  const roots = ['api/src', 'api/prisma', 'api/test', 'web/src', 'api/vitest.config.mts', 'api/vitest.integration.config.mts', 'web/vite.config.ts'].filter(
    (p) => fs.existsSync(bin(p)),
  )
  const res = await exec(process.execPath, [bin('node_modules/dependency-cruiser/bin/dependency-cruiser.mjs'), ...roots, '--config', '.dependency-cruiser.cjs', '--output-type', 'json'])
  let report
  try {
    report = parseJson(res.stdout)
  } catch {
    return { error: `dependency-cruiser não rodou (código ${res.code}): ${lastLines(res.stderr || res.stdout)}` }
  }
  const violations = []
  for (const v of report.summary?.violations ?? []) {
    if (v.cycle?.length) {
      // Uma linha para cada arquivo do ciclo, não só para o arquivo em que o dependency-cruiser parou.
      const members = [v.from, ...v.cycle.map((c) => c.name ?? c)]
      const detail = `ciclo: ${members.join(' -> ')}`
      for (const file of new Set(members)) violations.push({ rule: v.rule.name, file, detail })
    } else {
      violations.push({ rule: v.rule.name, file: v.from, detail: `importa ${v.to}` })
    }
  }
  return { violations }
}

// G5 e B1 ----------------------------------------------------------------------------------------
async function sourceRules() {
  // Import tardio: o scanner usa o pacote typescript da raiz, que pode ainda não estar instalado quando o comando começa.
  const { checkSourceRules } = await import('./checks/source-rules.mjs')
  const violations = checkSourceRules(ROOT).map((v) => ({ rule: v.rule, file: v.file, detail: `${v.line}:${v.column} ${v.message}` }))
  return { violations }
}

// B4 ---------------------------------------------------------------------------------------------
async function docsRules() {
  const violations = checkDocs(ROOT).map((v) => ({ rule: v.rule, file: v.file, detail: `linha ${v.line}: ${v.message}` }))
  return { violations }
}

// G10 --------------------------------------------------------------------------------------------
const KNIP_TYPES = {
  files: 'arquivo sem uso',
  dependencies: 'dependência sem uso',
  devDependencies: 'devDependency sem uso',
  optionalPeerDependencies: 'peerDependency opcional sem uso',
  unlisted: 'pacote usado e não declarado no package.json',
  binaries: 'binário usado e não declarado',
  unresolved: 'import que não resolve',
  exports: 'export sem uso',
  types: 'tipo exportado sem uso',
  nsExports: 'export sem uso (namespace)',
  nsTypes: 'tipo sem uso (namespace)',
  namespaceMembers: 'membro de namespace sem uso',
  enumMembers: 'membro de enum sem uso',
  duplicates: 'export duplicado',
  catalog: 'entrada de catálogo sem uso',
  catalogReferences: 'referência de catálogo inválida',
  subpaths: 'subpath sem uso',
}
const PACKAGE_LEVEL = new Set(['dependencies', 'devDependencies', 'optionalPeerDependencies', 'binaries', 'catalog'])

async function knip(pkg) {
  // --no-suppressions: arquivo de supressões do knip não esconde violação.
  const res = await exec(process.execPath, [bin('node_modules/knip/bin/knip.js'), '--config', 'knip.json', '--reporter', 'json', '--no-progress', '--no-suppressions'], {
    cwd: bin(pkg),
  })
  let report
  try {
    report = parseJson(res.stdout)
  } catch {
    return { error: `knip não rodou (código ${res.code}): ${lastLines(res.stderr || res.stdout)}` }
  }
  const violations = []
  for (const issue of report.issues ?? []) {
    for (const [type, label] of Object.entries(KNIP_TYPES)) {
      for (const item of issue[type] ?? []) {
        const names = Array.isArray(item) ? item.map((i) => i.name) : [item.name]
        if (type === 'files') {
          violations.push({ rule: 'G10', file: `${pkg}/${issue.file}`, detail: label })
        } else {
          violations.push({
            rule: 'G10',
            file: `${pkg}/${issue.file}`,
            extra: names.join(', '),
            detail: PACKAGE_LEVEL.has(type) ? label : `${label}${item.line ? ` (linha ${item.line})` : ''}`,
          })
        }
      }
    }
  }
  // Export marcado com tag (@public, @internal...) que o knip deixou de reportar também é supressão.
  for (const item of report.suppressed ?? []) {
    violations.push({ rule: 'G10', file: `${pkg}/${item.file ?? item.filePath ?? 'knip.json'}`, extra: item.name ?? item.symbol ?? '', detail: 'supressão do knip não vale' })
  }
  if (res.code !== 0 && violations.length === 0) {
    return { error: `knip saiu com código ${res.code}: ${lastLines(res.stderr || res.stdout)}` }
  }
  return { violations }
}

// Pré-requisitos ---------------------------------------------------------------------------------
async function ensureDependencies(pkgs) {
  for (const pkg of pkgs) {
    if (fs.existsSync(bin(pkg, 'node_modules'))) continue
    console.log(`Instalando dependências de ${pkg || '.'} (npm ci)...`)
    const res = await exec('npm', ['ci', '--no-audit', '--no-fund'], { cwd: bin(pkg), timeoutMs: 900_000 })
    if (res.code !== 0) throw new Error(`npm ci falhou em ${pkg || '.'}: ${lastLines(res.stderr || res.stdout)}`)
  }
  if (pkgs.includes('api') && !fs.existsSync(bin('api/node_modules/.prisma/client/index.d.ts'))) {
    console.log('Gerando o Prisma Client (prisma generate)...')
    const res = await exec(process.execPath, [bin('api/node_modules/prisma/build/index.js'), 'generate'], { cwd: bin('api') })
    if (res.code !== 0) throw new Error(`prisma generate falhou: ${lastLines(res.stderr || res.stdout)}`)
  }
}

// Principal --------------------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--regras')) {
    for (const r of RULES) console.log(`${r.id.padEnd(4)} ${r.title}  [${r.tool}]`)
    return 0
  }
  const wanted = new Set(args.map((a) => a.toUpperCase()))
  const unknown = [...wanted].filter((id) => !RULE_ORDER.has(id))
  if (unknown.length) {
    console.error(`Regra desconhecida: ${unknown.join(', ')}. Regras: ${RULES.map((r) => r.id).join(' ')}`)
    return 2
  }
  const selected = wanted.size ? wanted : new Set(RULE_ORDER.keys())
  const checks = CHECKS.filter((c) => c.rules.some((r) => selected.has(r)))

  console.log(`Gates do Balcão: ${[...selected].sort((a, b) => RULE_ORDER.get(a) - RULE_ORDER.get(b)).join(' ')}`)
  try {
    await ensureDependencies(['', 'api', 'web'])
  } catch (err) {
    console.log(`\nNão deu para preparar as dependências: ${err.message}`)
    console.log('Violações (1):')
    console.log(`${[...selected][0]} package.json  (dependências não instaladas; rode npm run up)`)
    return 1
  }

  const results = await Promise.all(
    checks.map(async (check) => {
      const started = Date.now()
      let outcome
      try {
        outcome = await check.run()
      } catch (err) {
        outcome = { error: err?.stack || String(err) }
      }
      return { check, outcome, seconds: ((Date.now() - started) / 1000).toFixed(1) }
    }),
  )

  const all = []
  for (const { check, outcome, seconds } of results) {
    const rules = check.rules.filter((r) => selected.has(r))
    if (outcome.error) {
      console.log(`\n[ERRO]  ${check.name} (${rules.join(', ')}) ${seconds}s: a ferramenta não rodou`)
      console.log(`        ${clip(outcome.error, 600)}`)
      for (const rule of rules) all.push({ rule, file: check.target, detail: `${check.name} não rodou; veja acima` })
      continue
    }
    const mine = outcome.violations.filter((v) => selected.has(v.rule))
    console.log(`\n[${mine.length ? 'FALHA' : 'ok'}]${mine.length ? '' : '   '} ${check.name} (${rules.join(', ')}) ${seconds}s${mine.length ? `: ${mine.length} problema(s)` : ''}`)
    for (const v of mine) console.log(`        ${v.rule} ${v.file}${v.extra ? ` ${v.extra}` : ''}  ${clip(v.detail, 220)}`)
    all.push(...mine)
  }

  const grouped = new Map()
  for (const v of all) {
    const key = `${v.rule}|${v.file}|${v.extra ?? ''}`
    const entry = grouped.get(key) ?? { ...v, count: 0 }
    entry.count++
    grouped.set(key, entry)
  }
  const lines = [...grouped.values()].sort((a, b) => RULE_ORDER.get(a.rule) - RULE_ORDER.get(b.rule) || a.file.localeCompare(b.file) || (a.extra ?? '').localeCompare(b.extra ?? ''))

  console.log('')
  if (lines.length === 0) {
    console.log(`Gates: tudo certo (${checks.length} verificações, nenhuma violação).`)
    return 0
  }
  console.log(`Gates: FALHARAM. Detalhe de cada regra em docs/gates.md. Violações (${lines.length}):`)
  for (const v of lines) {
    const more = v.count > 1 ? ` (+${v.count - 1})` : ''
    console.log(`${v.rule} ${v.file}${v.extra ? ` ${v.extra}` : ''}  (${clip(v.detail, 140)}${more})`)
  }
  return 1
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err)
    process.exit(1)
  },
)
