import OpenAI from 'openai'
import { type Classification, TICKET_CATEGORIES, TICKET_PRIORITIES, type TicketCategory, type TicketPriority } from '../domain/ticket'

type TicketInput = {
  title: string
  description: string
}

type ReplyInput = {
  customerName: string
  title: string
  description: string
}

export type AiSettings = {
  mode: 'fake' | 'openai'
  openaiApiKey?: string
}

const MODEL = 'gpt-4o-mini'

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function containsAny(text: string, words: string[]) {
  return words.some((w) => text.includes(w))
}

export function classifyFake(ticket: TicketInput): Classification {
  if (ticket.title.toLowerCase().includes('[falha-ia]')) {
    throw new Error('classificacao falhou')
  }
  const text = normalize(`${ticket.title} ${ticket.description}`)

  let category: TicketCategory = 'other'
  if (containsAny(text, ['fatura', 'cobranca', 'boleto', 'pagamento', 'reembolso'])) category = 'billing'
  else if (containsAny(text, ['senha', 'login', 'acesso', 'conta bloqueada'])) category = 'account'
  else if (containsAny(text, ['erro', 'bug', 'falha', 'nao funciona', 'travou'])) category = 'technical'

  let priority: TicketPriority = 'medium'
  if (containsAny(text, ['urgente', 'fora do ar', 'parado'])) priority = 'urgent'
  else if (containsAny(text, ['nao consigo', 'bloquead'])) priority = 'high'
  else if (containsAny(text, ['duvida', 'sugestao'])) priority = 'low'

  return { category, priority }
}

export function suggestReplyFake(input: { customerName: string; title: string }) {
  return `Olá, ${input.customerName}! Recebemos o seu chamado "${input.title}" e a nossa equipe já está analisando.`
}

async function classifyWithOpenAI(client: OpenAI, ticket: TicketInput): Promise<Classification> {
  const completion = await client.chat.completions.create({
    model: MODEL,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content:
          'Você classifica chamados de suporte. Responda só com JSON no formato {"category": "...", "priority": "..."}. ' +
          `category: ${TICKET_CATEGORIES.join(', ')}. priority: ${TICKET_PRIORITIES.join(', ')}.`,
      },
      { role: 'user', content: `Título: ${ticket.title}\n\nDescrição: ${ticket.description}` },
    ],
  })
  const data: { category?: unknown; priority?: unknown } = JSON.parse(completion.choices[0].message.content || '{}')
  const category = TICKET_CATEGORIES.find((c) => c === data.category)
  const priority = TICKET_PRIORITIES.find((p) => p === data.priority)
  if (!category || !priority) {
    throw new Error('resposta da IA fora do formato')
  }
  return { category, priority }
}

async function suggestWithOpenAI(client: OpenAI, input: ReplyInput) {
  const completion = await client.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: 'Você é um atendente de suporte educado. Escreva uma resposta curta em português.' },
      { role: 'user', content: `Cliente: ${input.customerName}\nTítulo: ${input.title}\n\n${input.description}` },
    ],
  })
  return completion.choices[0].message.content || ''
}

// Modo fake por padrão: classifica por palavras-chave e não precisa de chave.
// O cliente da OpenAI só é criado na hora da chamada, como antes (sem chave, falha a chamada, não a subida).
export function createAiClient(settings: AiSettings) {
  const openai = () => new OpenAI({ apiKey: settings.openaiApiKey })
  return {
    async classifyTicket(ticket: TicketInput): Promise<Classification> {
      return settings.mode === 'openai' ? classifyWithOpenAI(openai(), ticket) : classifyFake(ticket)
    },
    async suggestReply(input: ReplyInput): Promise<string> {
      return settings.mode === 'openai' ? suggestWithOpenAI(openai(), input) : suggestReplyFake(input)
    },
  }
}
