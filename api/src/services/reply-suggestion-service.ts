import { DomainError } from '../domain/errors'
import type { CurrentUser } from '../domain/ticket'
import type { UserRepository } from '../repositories/user-repository'
import type { TicketService } from './ticket-service'

// Porta para quem escreve a sugestão (implementada em api/src/integrations/ai-client.ts).
export interface ReplySuggester {
  suggestReply(input: { customerName: string; title: string; description: string }): Promise<string>
}

export class ReplySuggestionService {
  constructor(
    private tickets: TicketService,
    private users: UserRepository,
    private suggester: ReplySuggester,
  ) {}

  async suggest(user: CurrentUser, ticketId: string) {
    if (user.role === 'customer') {
      throw new DomainError('forbidden', 'Só atendentes e admins podem pedir sugestão')
    }
    const ticket = await this.tickets.getById(user, ticketId)
    const customer = await this.users.findById(ticket.customerId)
    const customerName = customer ? customer.name : 'cliente'
    return this.suggester.suggestReply({ customerName, title: ticket.title, description: ticket.description })
  }
}
