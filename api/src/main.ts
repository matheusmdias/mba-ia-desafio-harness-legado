// Entrada da API e raiz de composição: lê a configuração, monta repositórios e serviços e sobe o Express.
import { aiConfig, apiConfig } from './config/env'
import { createApp } from './http/app'
import { createAiClient } from './integrations/ai-client'
import { attachmentRepository } from './repositories/attachment-repository'
import { databaseProbe } from './repositories/database-probe'
import { replyRepository } from './repositories/reply-repository'
import { statsRepository } from './repositories/stats-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { ReplySuggestionService } from './services/reply-suggestion-service'
import { StatsService } from './services/stats-service'
import { TicketService } from './services/ticket-service'

const config = apiConfig()
const tickets = new TicketService(ticketRepository, replyRepository)

const app = createApp({
  corsOrigin: config.corsOrigin,
  jwtSecret: config.jwtSecret,
  services: {
    auth: new AuthService(userRepository),
    tickets,
    attachments: new AttachmentService(attachmentRepository, tickets, config.uploadDir),
    suggestions: new ReplySuggestionService(tickets, userRepository, createAiClient(aiConfig())),
    stats: new StatsService(statsRepository),
    health: new HealthService(databaseProbe),
  },
})

app.listen(config.port, () => {
  console.log(`API rodando em ${config.publicUrl}`)
})
