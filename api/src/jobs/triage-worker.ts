// Entrada do worker de triagem (processo separado da API) e raiz de composição dele.
import { aiConfig, triageConfig } from '../config/env'
import { createAiClient } from '../integrations/ai-client'
import { ticketRepository } from '../repositories/ticket-repository'
import { TriageService } from '../services/triage-service'

const { intervalMs } = triageConfig()
const triage = new TriageService(ticketRepository, createAiClient(aiConfig()))

async function loop() {
  try {
    await triage.runOnce()
  } catch (err) {
    console.log('erro no worker', err)
  }
  setTimeout(loop, intervalMs)
}

console.log(`worker de triagem rodando a cada ${intervalMs}ms`)
void loop()
