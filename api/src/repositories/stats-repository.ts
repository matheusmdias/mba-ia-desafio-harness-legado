import type { TicketCategory, TicketPriority, TicketStatus } from '../domain/ticket'
import { prisma } from './prisma'

type Count<K extends string, V> = { [key in K]: V } & { count: number }

export interface StatsRepository {
  countByStatus(): Promise<Count<'status', TicketStatus>[]>
  countByCategory(): Promise<Count<'category', TicketCategory | null>[]>
  countByPriority(): Promise<Count<'priority', TicketPriority | null>[]>
}

class PrismaStatsRepository implements StatsRepository {
  async countByStatus() {
    const rows = await prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } })
    return rows.map((row) => ({ status: row.status, count: row._count._all }))
  }

  async countByCategory() {
    const rows = await prisma.ticket.groupBy({ by: ['category'], _count: { _all: true } })
    return rows.map((row) => ({ category: row.category, count: row._count._all }))
  }

  async countByPriority() {
    const rows = await prisma.ticket.groupBy({ by: ['priority'], _count: { _all: true } })
    return rows.map((row) => ({ priority: row.priority, count: row._count._all }))
  }
}

export const statsRepository: StatsRepository = new PrismaStatsRepository()
