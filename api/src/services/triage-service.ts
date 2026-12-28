import type { Classification } from '../domain/ticket'
import type { TicketRepository } from '../repositories/ticket-repository'

const BATCH_SIZE = 10

// Porta para quem classifica o chamado (implementada em api/src/integrations/ai-client.ts).
export interface TicketClassifier {
  classifyTicket(ticket: { title: string; description: string }): Promise<Classification>
}

export class TriageService {
  constructor(
    private tickets: TicketRepository,
    private classifier: TicketClassifier,
  ) {}

  async runOnce() {
    const pending = await this.tickets.findPendingTriage(BATCH_SIZE)

    for (const ticket of pending) {
      try {
        const result = await this.classifier.classifyTicket(ticket)
        await this.tickets.update(ticket.id, { category: result.category, priority: result.priority, triageStatus: 'done' })
        console.log(`chamado ${ticket.id} triado: ${result.category}/${result.priority}`)
      } catch (err) {
        console.log(`falha na triagem do chamado ${ticket.id}: ${err instanceof Error ? err.message : String(err)}`)
        await this.tickets.update(ticket.id, { triageStatus: 'failed' })
      }
    }
  }
}
