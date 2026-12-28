// Única porta de entrada da configuração da API e do worker (regra G5: process.env só aqui).
// Os valores vêm do api/.env, que o `npm run up` gera com as portas, o banco e a pasta de anexos
// desta cópia. Endereço não tem valor padrão no código: faltou no .env, o processo para na subida.
import path from 'node:path'
import { z } from 'zod'

const required = (name: string) => z.string({ error: `${name} não definida (rode npm run up ou veja api/.env.example)` }).min(1)

export function databaseConfig() {
  const env = z
    .object({
      DATABASE_URL: required('DATABASE_URL'),
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    })
    .parse(process.env)
  return { databaseUrl: env.DATABASE_URL, nodeEnv: env.NODE_ENV }
}

export function apiConfig() {
  const env = z
    .object({
      PORT: required('PORT').regex(/^\d+$/, 'PORT precisa ser um número de porta'),
      CORS_ORIGIN: required('CORS_ORIGIN'),
      UPLOAD_DIR: required('UPLOAD_DIR'),
      JWT_SECRET: z.string().min(1).default('dev-secret'),
    })
    .parse(process.env)
  return {
    port: env.PORT,
    publicUrl: `http://localhost:${env.PORT}`,
    corsOrigin: env.CORS_ORIGIN,
    uploadDir: path.resolve(env.UPLOAD_DIR),
    jwtSecret: env.JWT_SECRET,
  }
}

export function aiConfig() {
  return {
    mode: process.env.AI_MODE === 'openai' ? ('openai' as const) : ('fake' as const),
    openaiApiKey: process.env.OPENAI_API_KEY,
  }
}

export function triageConfig() {
  return { intervalMs: Number(process.env.TRIAGE_INTERVAL_MS || 2000) }
}
