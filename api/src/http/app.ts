import cors from 'cors'
import express from 'express'
import type { AttachmentService } from '../services/attachment-service'
import type { AuthService } from '../services/auth-service'
import type { HealthService } from '../services/health-service'
import type { ReplySuggestionService } from '../services/reply-suggestion-service'
import type { StatsService } from '../services/stats-service'
import type { TicketService } from '../services/ticket-service'
import { errorHandler, notFoundHandler } from './errors'
import { createAuth } from './middlewares/auth'
import { attachmentRoutes } from './routes/attachments'
import { authRoutes } from './routes/auth'
import { healthRoutes } from './routes/health'
import { statsRoutes } from './routes/stats'
import { ticketRoutes } from './routes/tickets'

export type AppOptions = {
  corsOrigin: string
  jwtSecret: string
  services: {
    auth: AuthService
    tickets: TicketService
    attachments: AttachmentService
    suggestions: ReplySuggestionService
    stats: StatsService
    health: HealthService
  }
}

// A app não monta dependência nenhuma: recebe os serviços prontos (api/src/main.ts faz a montagem).
export function createApp({ corsOrigin, jwtSecret, services }: AppOptions) {
  const auth = createAuth(jwtSecret)
  const app = express()

  app.use(cors({ origin: corsOrigin }))
  app.use(express.json())

  app.use('/api/health', healthRoutes(services.health))
  app.use('/api/auth', authRoutes(services.auth, auth))
  app.use(
    '/api/tickets',
    ticketRoutes({ tickets: services.tickets, attachments: services.attachments, suggestions: services.suggestions, requireAuth: auth.requireAuth }),
  )
  app.use('/api/attachments', attachmentRoutes(services.attachments, auth.requireAuth))
  app.use('/api/stats', statsRoutes(services.stats, auth.requireAuth))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
