import { PrismaClient } from '@prisma/client'
import { databaseConfig } from '../config/env'

const config = databaseConfig()

export const prisma = new PrismaClient({
  datasources: { db: { url: config.databaseUrl } },
  log: config.nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
})
