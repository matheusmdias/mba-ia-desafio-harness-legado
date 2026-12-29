// G5 e B1: regras que olham o código-fonte (AST do TypeScript), não o grafo de imports.
//
// G5: leitura de variável de ambiente (process.env ou import.meta.env) só em api/src/config/ e web/src/config/.
//     Pega também as formas indiretas: process['env'], const { env } = process, globalThis.process.env,
//     import { env } from 'node:process', require('process').env, (process as X).env, import.meta['env'] e os
//     apelidos: const p = process (ou globalThis.process, import.meta, atribuição simples, parâmetro com valor
//     padrão) seguido de p.env, p['env'] ou const { env } = p. Usar process.exit, process.on etc. continua livre.
// B1: endereço fixo (URL com esquema, localhost, IP de loopback, pasta temporária, porta literal em listen()
//     ou em `port:`) só em config/. Motivo: o Balcão tinha origem do CORS, URL da API e pasta de anexos fixas,
//     e duas cópias não subiam juntas.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const CODE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage'])

// Pastas varridas e a pasta de configuração de cada uma (a exceção que define as regras G5 e B1).
const TREES = [
  { root: 'api/src', configDir: 'api/src/config/' },
  { root: 'web/src', configDir: 'web/src/config/' },
]

const PROCESS_MODULES = new Set(['process', 'node:process'])
const ADDRESS_PATTERNS = [
  { re: /[a-z][a-z0-9+.-]*:\/\//i, what: 'URL fixa' },
  { re: /\blocalhost\b/i, what: 'localhost fixo' },
  { re: /\b127\.0\.0\.1\b|\b0\.0\.0\.0\b|\[::1?\]/, what: 'IP fixo' },
  { re: /(^|[^\w.])\/(tmp|var\/tmp)(\/|$)/, what: 'pasta temporária fixa' },
]

export function listSourceFiles(repoRoot) {
  const files = []
  for (const tree of TREES) {
    walk(path.join(repoRoot, tree.root), files)
  }
  return files.map((abs) => path.relative(repoRoot, abs).split(path.sep).join('/'))
}

function walk(dir, files) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), files)
    } else if (CODE_FILE.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(path.join(dir, entry.name))
    }
  }
}

export function checkSourceRules(repoRoot) {
  const violations = []
  for (const rel of listSourceFiles(repoRoot)) {
    const tree = TREES.find((t) => rel.startsWith(`${t.root}/`))
    if (!tree || rel.startsWith(tree.configDir)) continue
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8')
    const kind = rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const source = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, kind)
    for (const finding of scan(source)) {
      const { line, character } = source.getLineAndCharacterOfPosition(finding.pos)
      violations.push({ rule: finding.rule, file: rel, line: line + 1, column: character + 1, message: finding.message })
    }
  }
  return violations
}

function scan(source) {
  const findings = []
  const processAliases = new Set()
  const metaAliases = new Set()

  const report = (rule, node, message) => findings.push({ rule, pos: node.getStart(source), message })

  function unwrap(node) {
    let current = node
    while (
      ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isSatisfiesExpression(current)
    ) {
      current = current.expression
    }
    return current
  }

  function isRequireOf(node, modules) {
    const n = unwrap(node)
    return (
      ts.isCallExpression(n) &&
      ts.isIdentifier(n.expression) &&
      n.expression.text === 'require' &&
      n.arguments.length > 0 &&
      ts.isStringLiteralLike(n.arguments[0]) &&
      modules.has(n.arguments[0].text)
    )
  }

  function propertyName(node) {
    if (ts.isPropertyAccessExpression(node)) return node.name.text
    if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      return node.argumentExpression.text
    }
    return undefined
  }

  function isProcessLike(node) {
    const n = unwrap(node)
    if (ts.isIdentifier(n)) return n.text === 'process' || processAliases.has(n.text)
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) return propertyName(n) === 'process'
    return isRequireOf(n, PROCESS_MODULES)
  }

  function isImportMeta(node) {
    const n = unwrap(node)
    if (ts.isIdentifier(n)) return metaAliases.has(n.text)
    return ts.isMetaProperty(n) && n.keywordToken === ts.SyntaxKind.ImportKeyword && n.name.text === 'meta'
  }

  function envSource(node) {
    if (isProcessLike(node)) return 'process.env'
    if (isImportMeta(node)) return 'import.meta.env'
    return undefined
  }

  function collectProcessAliases(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && PROCESS_MODULES.has(node.moduleSpecifier.text)) {
      const clause = node.importClause
      if (clause?.name) processAliases.add(clause.name.text)
      const bindings = clause?.namedBindings
      if (bindings && ts.isNamespaceImport(bindings)) processAliases.add(bindings.name.text)
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          const imported = (element.propertyName ?? element.name).text
          if (imported === 'env') report('G5', element, `import de env do módulo ${node.moduleSpecifier.text} fora de config/`)
          if (imported === 'default') processAliases.add(element.name.text)
        }
      }
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const expr = node.moduleReference.expression
      if (ts.isStringLiteral(expr) && PROCESS_MODULES.has(expr.text)) processAliases.add(node.name.text)
    }
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name) && isRequireOf(node.initializer, PROCESS_MODULES)) {
      processAliases.add(node.name.text)
    }
    ts.forEachChild(node, collectProcessAliases)
  }

  // Nome que recebe process/import.meta: const p = process, let m = import.meta, p = globalThis.process,
  // function f(p = process). Repete até não achar apelido novo, para pegar apelido de apelido (const q = p).
  function aliasBinding(node) {
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node)) && ts.isIdentifier(node.name) && node.initializer) {
      return [node.name.text, node.initializer]
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = unwrap(node.left)
      if (ts.isIdentifier(left)) return [left.text, node.right]
    }
    return null
  }

  function collectValueAliases() {
    let changed = true
    const walk = (node) => {
      const binding = aliasBinding(node)
      if (binding) {
        const [name, value] = binding
        if (!processAliases.has(name) && isProcessLike(value)) {
          processAliases.add(name)
          changed = true
        } else if (!metaAliases.has(name) && isImportMeta(value)) {
          metaAliases.add(name)
          changed = true
        }
      }
      ts.forEachChild(node, walk)
    }
    while (changed) {
      changed = false
      walk(source)
    }
  }

  function visit(node) {
    // process.env, process['env'], globalThis.process.env, import.meta.env, import.meta['env'], require('process').env
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && propertyName(node) === 'env') {
      const what = envSource(node.expression)
      if (what) report('G5', node, `${what} fora de config/`)
    }
    // const { env } = process / const { env: e } = import.meta / function f({ env } = process)
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node)) && node.initializer && ts.isObjectBindingPattern(node.name)) {
      const what = envSource(node.initializer)
      if (what) {
        for (const element of node.name.elements) {
          const key = element.propertyName ?? element.name
          if ((ts.isIdentifier(key) || ts.isStringLiteralLike(key)) && key.text === 'env') {
            report('G5', element, `${what} (desestruturado) fora de config/`)
          }
        }
      }
    }
    // B1: endereços fixos em literais de texto
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) {
      if (!isModuleSpecifier(node)) {
        const value = node.text
        const hit = ADDRESS_PATTERNS.find((p) => p.re.test(value))
        if (hit) report('B1', node, `${hit.what} fora de config/: ${JSON.stringify(value.length > 60 ? `${value.slice(0, 57)}...` : value)}`)
      }
    }
    // B1: porta literal em .listen(4000) ou { port: 4000 }
    if (ts.isCallExpression(node) && node.arguments.length > 0 && ts.isNumericLiteral(unwrap(node.arguments[0]))) {
      const callee = node.expression
      if ((ts.isPropertyAccessExpression(callee) && callee.name.text === 'listen') || (ts.isIdentifier(callee) && callee.text === 'listen')) {
        report('B1', node.arguments[0], 'porta fixa em listen() fora de config/')
      }
    }
    if (ts.isPropertyAssignment(node) && ts.isNumericLiteral(unwrap(node.initializer))) {
      const name = node.name
      if ((ts.isIdentifier(name) || ts.isStringLiteralLike(name)) && /^port$/i.test(name.text)) {
        report('B1', node.initializer, 'porta fixa em `port:` fora de config/')
      }
    }
    ts.forEachChild(node, visit)
  }

  function isModuleSpecifier(node) {
    const parent = node.parent
    if (!parent) return false
    if ((ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) && parent.moduleSpecifier === node) return true
    if (ts.isExternalModuleReference(parent)) return true
    if (ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent)) return true
    if (ts.isCallExpression(parent) && parent.arguments[0] === node) {
      return parent.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(parent.expression) && parent.expression.text === 'require')
    }
    return false
  }

  collectProcessAliases(source)
  collectValueAliases()
  visit(source)
  return findings
}
