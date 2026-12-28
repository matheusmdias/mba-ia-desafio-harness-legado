import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// A porta do front vem do web/.env.local que o `npm run up` gera para esta cópia (WEB_PORT).
// strictPort: se a porta estiver ocupada, o Vite falha em vez de pular para outra
// (o front de uma cópia nunca pode cair no endereço de outra).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      port: Number(env.WEB_PORT) || 5173,
      strictPort: true,
    },
  }
})
