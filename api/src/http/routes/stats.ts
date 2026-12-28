import { type RequestHandler, Router } from 'express'
import type { StatsService } from '../../services/stats-service'
import { requireRole } from '../middlewares/auth'

export function statsRoutes(stats: StatsService, requireAuth: RequestHandler) {
  const router = Router()

  router.get('/', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      res.json(await stats.summary())
    } catch (err) {
      next(err)
    }
  })

  return router
}
