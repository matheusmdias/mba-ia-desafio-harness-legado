import { describe, expect, it } from 'vitest'
import { DomainError } from '../domain/errors'
import type { Attachment, CurrentUser, Ticket } from '../domain/ticket'
import type { AttachmentRepository } from '../repositories/attachment-repository'
import { AttachmentService, type IncomingFile } from './attachment-service'
import type { TicketService } from './ticket-service'

function fakeTicketService(ticket: Pick<Ticket, 'id' | 'customerId'>) {
  return {
    getById: async (user: CurrentUser, id: string) => {
      if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
        throw new DomainError('not_found', 'Chamado não encontrado')
      }
      return ticket
    },
  } as unknown as TicketService
}

const fakeAttachments: AttachmentRepository = {
  create: async (data): Promise<Attachment> => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async () => null,
}

const ticket = { id: 't1', customerId: 'c1' }
const customer: CurrentUser = { id: 'c1', role: 'customer' }

function file(size: number, mimeType: string, originalName: string): IncomingFile {
  return { size, mimeType, originalName, content: Buffer.from('') }
}

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTicketService(ticket), '/nao-usado-nestes-testes')

  it('exige arquivo', async () => {
    await expect(service.upload(customer, 't1', undefined)).rejects.toMatchObject({ code: 'validation_error' })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    const big = file(5 * 1024 * 1024 + 1, 'text/plain', 'a.txt')
    await expect(service.upload(customer, 't1', big)).rejects.toMatchObject({ code: 'file_too_large' })
  })

  it('recusa tipo não suportado', async () => {
    await expect(service.upload(customer, 't1', file(10, 'image/gif', 'a.gif'))).rejects.toMatchObject({ code: 'unsupported_type' })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload({ id: 'c2', role: 'customer' }, 't1', undefined)).rejects.toMatchObject({ code: 'not_found' })
  })
})
