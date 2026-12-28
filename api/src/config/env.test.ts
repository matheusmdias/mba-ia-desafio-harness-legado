import { afterEach, describe, expect, it } from 'vitest'
import { aiConfig, apiConfig, triageConfig } from './env'

const original = { ...process.env }

afterEach(() => {
  process.env = { ...original }
})

describe('config', () => {
  it('a IA fica no modo fake por padrão e com qualquer valor diferente de openai', () => {
    delete process.env.AI_MODE
    expect(aiConfig().mode).toBe('fake')
    process.env.AI_MODE = 'qualquer'
    expect(aiConfig().mode).toBe('fake')
    process.env.AI_MODE = 'openai'
    expect(aiConfig().mode).toBe('openai')
  })

  it('a triagem roda a cada 2 s por padrão', () => {
    delete process.env.TRIAGE_INTERVAL_MS
    expect(triageConfig().intervalMs).toBe(2000)
  })

  it('a API não sobe sem porta, origem do CORS e pasta de anexos', () => {
    delete process.env.PORT
    delete process.env.CORS_ORIGIN
    delete process.env.UPLOAD_DIR
    expect(() => apiConfig()).toThrow(/PORT não definida/)
  })

  it('a pasta de anexos vira caminho absoluto', () => {
    Object.assign(process.env, { PORT: '4100', CORS_ORIGIN: 'http://localhost:5200', UPLOAD_DIR: 'anexos' })
    const config = apiConfig()
    expect(config.uploadDir.startsWith('/')).toBe(true)
    expect(config.publicUrl).toBe('http://localhost:4100')
  })
})
