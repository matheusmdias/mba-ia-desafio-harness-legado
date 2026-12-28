import type { NextFunction, Request, RequestHandler, Response } from 'express'
import jwt from 'jsonwebtoken'
import type { CurrentUser } from '../../domain/ticket'

// Usuário autenticado de cada requisição (preenchido por requireAuth).
const users = new WeakMap<Request, CurrentUser>()

export function currentUser(req: Request): CurrentUser {
  const user = users.get(req)
  if (!user) throw new Error('currentUser() chamado numa rota sem requireAuth')
  return user
}

export type Auth = {
  signToken(user: { id: string; role: string }): string
  requireAuth: RequestHandler
}

export function createAuth(secret: string): Auth {
  return {
    signToken(user) {
      return jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '8h' })
    },
    requireAuth(req: Request, res: Response, next: NextFunction) {
      const header = req.headers.authorization
      if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
      }
      try {
        const payload = jwt.verify(header.slice(7), secret)
        const claims: { sub?: string; role?: CurrentUser['role'] } = typeof payload === 'object' ? payload : {}
        users.set(req, { id: claims.sub, role: claims.role } as CurrentUser)
        next()
      } catch {
        return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
      }
    },
  }
}

export function requireRole(...roles: string[]): RequestHandler {
  return (req, res, next) => {
    const user = users.get(req)
    if (!user || !roles.includes(user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
    }
    next()
  }
}
