// Atualiza chaves de um arquivo .env sem mexer nas outras (ex.: AI_MODE e OPENAI_API_KEY de quem
// configurou a IA real continuam como estavam).
import fs from 'node:fs'

export function upsertEnvFile(file, values, { template, header } = {}) {
  let text = ''
  if (fs.existsSync(file)) text = fs.readFileSync(file, 'utf8')
  else if (template && fs.existsSync(template)) text = fs.readFileSync(template, 'utf8')
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  for (const [key, value] of Object.entries(values)) {
    const raw = String(value)
    const line = `${key}=${/[\s#"']/.test(raw) ? JSON.stringify(raw) : raw}`
    const index = lines.findIndex((l) => l.replace(/^export\s+/, '').startsWith(`${key}=`))
    if (index >= 0) lines[index] = line
    else lines.push(line)
  }
  if (header && !lines[0]?.startsWith('#')) lines.unshift(header)
  fs.writeFileSync(file, `${lines.join('\n')}\n`)
}

export function readEnvValue(file, key) {
  try {
    const line = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .find((l) => l.startsWith(`${key}=`))
    return line ? line.slice(key.length + 1) : undefined
  } catch {
    return undefined
  }
}
