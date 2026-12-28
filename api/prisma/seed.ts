// Seed idempotente: o `npm run up` roda a seed em toda subida, então ela pode rodar quantas vezes
// for preciso no mesmo banco. Contas: upsert por e-mail (sempre voltam com a senha documentada).
// Chamados de exemplo: só são criados se o cliente da seed ainda não tem um chamado com o mesmo título.
import { PrismaClient, type Role } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function upsertUser(name: string, email: string, password: string, role: Role) {
  const passwordHash = await bcrypt.hash(password, 10)
  return prisma.user.upsert({
    where: { email },
    update: { name, passwordHash, role },
    create: { name, email, passwordHash, role },
  })
}

async function main() {
  const admin = await upsertUser('Admin', 'admin@balcao.dev', 'Admin@123', 'admin')
  const agent = await upsertUser('Ana Atendente', 'agente@balcao.dev', 'Agente@123', 'agent')
  const customer = await upsertUser('Carlos Cliente', 'cliente@balcao.dev', 'Cliente@123', 'customer')

  const samples = [
    {
      title: 'Não consigo emitir a segunda via do boleto',
      description: 'Quando clico em segunda via aparece uma tela em branco. Preciso pagar até sexta.',
      customerId: customer.id,
    },
    {
      title: 'Erro ao salvar o perfil',
      description: 'Ao alterar o telefone no perfil aparece a mensagem "erro inesperado".',
      status: 'in_progress' as const,
      category: 'technical' as const,
      priority: 'medium' as const,
      triageStatus: 'done' as const,
      customerId: customer.id,
      assigneeId: agent.id,
      replies: {
        create: [{ authorId: agent.id, body: 'Oi, Carlos! Já estamos olhando o problema.' }],
      },
    },
    {
      title: 'Dúvida sobre troca de senha',
      description: 'Qual o tamanho mínimo de senha que o sistema aceita?',
      status: 'resolved' as const,
      category: 'account' as const,
      priority: 'low' as const,
      triageStatus: 'done' as const,
      customerId: customer.id,
      assigneeId: agent.id,
      replies: {
        create: [
          { authorId: agent.id, body: 'A senha precisa ter pelo menos 8 caracteres.' },
          { authorId: customer.id, body: 'Obrigado!' },
        ],
      },
    },
  ]

  let created = 0
  for (const data of samples) {
    const existing = await prisma.ticket.findFirst({ where: { customerId: customer.id, title: data.title } })
    if (existing) continue
    await prisma.ticket.create({ data })
    created++
  }

  console.log(
    `seed ok: ${admin.email}, ${agent.email}, ${customer.email} (chamados de exemplo: ${created} criado(s), ${samples.length - created} já existia(m))`,
  )
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
