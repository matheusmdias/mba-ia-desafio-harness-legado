// Única leitura de import.meta.env do front (regra G5). O `npm run up` grava web/.env.local
// com a URL da API desta cópia; sem ela o front não tem para onde mandar as chamadas.
const apiUrl: unknown = import.meta.env.VITE_API_URL

if (typeof apiUrl !== 'string' || apiUrl === '') {
  throw new Error('VITE_API_URL não definida: suba o ambiente com `npm run up` (ele gera web/.env.local).')
}

export const API_URL = apiUrl
