import type { DatabaseProbe } from '../repositories/database-probe'

export class HealthService {
  constructor(private database: DatabaseProbe) {}

  checkDatabase() {
    return this.database.ping()
  }
}
