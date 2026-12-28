// B4: a documentação (AGENTS.md, CLAUDE.md, README.md e docs/) só cita caminho, link e script npm que existem.
// Motivo: o CLAUDE.md antigo mandava rodar `npm run migrate` e apontava api/src/controllers/, api/tests/ e
// web/src/store/, que não existiam; e um agente, neste trabalho, documentou um comando que falhava. Doc que mente
// ensina errado o próximo agente, então ela passa pelo gate como o código.
import fs from 'node:fs'
import path from 'node:path'

// Pastas da raiz: um trecho de código que começa com elas é tratado como caminho do repositório.
const TOP_DIRS = ['api', 'web', 'docs', 'scripts', 'kit-gates', 'blackbox', '.githooks']
// Gerados pelo `npm run up` (não existem num clone limpo, mas são citados de propósito).
const GENERATED = ['.balcao', 'api/.env', 'web/.env.local', 'node_modules', 'api/node_modules', 'web/node_modules', 'blackbox/node_modules']

export function docFiles(repoRoot) {
  const files = ['AGENTS.md', 'CLAUDE.md', 'README.md'].filter((f) => fs.existsSync(path.join(repoRoot, f)))
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(repoRoot, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`
      if (entry.isDirectory()) walk(rel)
      else if (entry.name.endsWith('.md')) files.push(rel)
    }
  }
  if (fs.existsSync(path.join(repoRoot, 'docs'))) walk('docs')
  return files
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length
}

function codeSnippets(text) {
  const snippets = []
  const withoutFences = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (match, body, offset) => {
    snippets.push({ code: body, line: lineOf(text, offset) + 1 })
    return match.replace(/[^\n]/g, ' ')
  })
  for (const match of withoutFences.matchAll(/`([^`\n]+)`/g)) snippets.push({ code: match[1], line: lineOf(text, match.index) })
  return snippets
}

function scriptsOf(repoRoot, dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(repoRoot, dir, 'package.json'), 'utf8')).scripts ?? {}
  } catch {
    return null
  }
}

function checkPath(repoRoot, token) {
  const clean = token.replace(/^["'(]+|[)"',.;:]+$/g, '')
  const top = clean.split('/')[0]
  if (!clean.includes('/') || !TOP_DIRS.includes(top)) return null
  // Corta no primeiro curinga ou placeholder: api/src/**/*.test.ts -> api/src/
  const staticPart = clean.split(/[*{<[$]/)[0]
  const target = staticPart.endsWith('/') || staticPart === clean ? staticPart : staticPart.slice(0, staticPart.lastIndexOf('/') + 1)
  if (!target || GENERATED.some((g) => target === g || target.startsWith(`${g}/`))) return null
  return fs.existsSync(path.join(repoRoot, target)) ? null : `caminho inexistente: ${clean}`
}

function checkNpm(repoRoot, code) {
  const problems = []
  for (const match of code.matchAll(/\bnpm\s+(?:run\s+([\w:.-]+)|(test|start))\b([^;&|\n]*)/g)) {
    const script = match[1] ?? match[2]
    const prefix = match[3].match(/--prefix\s+(\S+)/)?.[1] ?? '.'
    if (prefix.includes('<')) continue // placeholder explicado no texto: npm test --prefix <pasta>
    const scripts = scriptsOf(repoRoot, prefix)
    if (scripts === null) problems.push(`npm ${match[1] ? `run ${script}` : script}: não existe ${prefix}/package.json`)
    else if (!(script in scripts)) problems.push(`script npm inexistente: "${script}" não está em ${prefix === '.' ? '' : `${prefix}/`}package.json`)
  }
  return problems
}

export function checkDocs(repoRoot) {
  const violations = []
  for (const file of docFiles(repoRoot)) {
    const text = fs.readFileSync(path.join(repoRoot, file), 'utf8')
    const report = (line, message) => violations.push({ rule: 'B4', file, line, message })

    for (const { code, line } of codeSnippets(text)) {
      for (const token of code.split(/[\s=]+/)) {
        const problem = checkPath(repoRoot, token)
        if (problem) report(line, problem)
      }
      for (const problem of checkNpm(repoRoot, code)) report(line, problem)
    }

    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1]
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue
      const local = decodeURI(target.split('#')[0])
      if (!fs.existsSync(path.resolve(path.join(repoRoot, path.dirname(file)), local))) {
        report(lineOf(text, match.index), `link quebrado: ${target}`)
      }
    }
  }
  return violations
}
