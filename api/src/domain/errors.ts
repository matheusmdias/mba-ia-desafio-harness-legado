// Erros de regra de negócio. Os serviços lançam DomainError com um código estável;
// a camada HTTP (api/src/http/errors.ts) traduz o código para o status da resposta.
export type DomainErrorCode =
  | 'validation_error'
  | 'unauthorized'
  | 'invalid_credentials'
  | 'forbidden'
  | 'not_found'
  | 'invalid_transition'
  | 'email_taken'
  | 'file_too_large'
  | 'unsupported_type'

export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'DomainError'
  }
}
