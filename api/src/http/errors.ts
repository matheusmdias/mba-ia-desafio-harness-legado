import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { DomainError, type DomainErrorCode } from '../domain/errors'

// Tradução dos códigos de erro de negócio para status HTTP. O corpo da resposta é sempre
// {"error": "<código>", "message": "<mensagem>"}.
export const STATUS_BY_CODE: Record<DomainErrorCode, number> = {
  validation_error: 422,
  unauthorized: 401,
  invalid_credentials: 401,
  forbidden: 403,
  not_found: 404,
  invalid_transition: 409,
  email_taken: 409,
  file_too_large: 413,
  unsupported_type: 415,
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next)
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'not_found', message: 'Rota não encontrada' })
}

function hasField(err: unknown, field: string, value: string) {
  return typeof err === 'object' && err !== null && field in err && (err as Record<string, unknown>)[field] === value
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof DomainError) {
    return res.status(STATUS_BY_CODE[err.code]).json({ error: err.code, message: err.message })
  }
  if (hasField(err, 'name', 'MulterError')) {
    return res.status(422).json({ error: 'validation_error', message: (err as Error).message })
  }
  if (hasField(err, 'type', 'entity.parse.failed')) {
    return res.status(400).json({ error: 'bad_request', message: 'JSON inválido' })
  }
  console.log('erro inesperado', err)
  res.status(500).json({ error: 'internal_error', message: 'Erro interno' })
}
