import { Router } from 'express'
import type { AuthService } from '../../services/auth-service'
import { asyncHandler } from '../errors'
import { type Auth, currentUser } from '../middlewares/auth'

export function authRoutes(authService: AuthService, auth: Auth) {
  const router = Router()

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const user = await authService.register(req.body)
      res.status(201).json(user)
    }),
  )

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const user = await authService.login(req.body)
      res.json({ token: auth.signToken(user), user })
    }),
  )

  router.get(
    '/me',
    auth.requireAuth,
    asyncHandler(async (req, res) => {
      res.json(await authService.getProfile(currentUser(req).id))
    }),
  )

  return router
}
