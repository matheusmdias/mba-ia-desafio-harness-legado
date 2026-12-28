import type { Request, Response } from 'express'
import { describe, expect, it } from 'vitest'
import { DomainError } from '../domain/errors'
import { errorHandler, STATUS_BY_CODE } from './errors'

function fakeResponse() {
  const sent: { status?: number; body?: unknown } = {}
  const res = {
    status(code: number) {
      sent.status = code
      return res
    },
    json(body: unknown) {
      sent.body = body
      return res
    },
  }
  return { res: res as unknown as Response, sent }
}

function handle(err: unknown) {
  const { res, sent } = fakeResponse()
  errorHandler(err, {} as Request, res, () => undefined)
  return sent
}

describe('errorHandler', () => {
  it('traduz cada código de negócio para o status de antes', () => {
    expect(STATUS_BY_CODE).toEqual({
      validation_error: 422,
      unauthorized: 401,
      invalid_credentials: 401,
      forbidden: 403,
      not_found: 404,
      invalid_transition: 409,
      email_taken: 409,
      file_too_large: 413,
      unsupported_type: 415,
    })
  })

  it('responde {error, message} com o status do código', () => {
    expect(handle(new DomainError('invalid_transition', 'Chamado resolvido não pode ser assumido'))).toEqual({
      status: 409,
      body: { error: 'invalid_transition', message: 'Chamado resolvido não pode ser assumido' },
    })
  })

  it('erro do multer vira 422 e JSON inválido vira 400', () => {
    const multerError = Object.assign(new Error('Unexpected field'), { name: 'MulterError' })
    expect(handle(multerError)).toEqual({ status: 422, body: { error: 'validation_error', message: 'Unexpected field' } })
    expect(handle(Object.assign(new Error('x'), { type: 'entity.parse.failed' }))).toEqual({
      status: 400,
      body: { error: 'bad_request', message: 'JSON inválido' },
    })
  })
})
