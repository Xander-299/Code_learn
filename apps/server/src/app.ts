import Fastify, { type FastifyInstance } from 'fastify'

export type AppOptions = {
  logger?: boolean
}

/**
 * 组装 API。不监听端口，测试可以直接用 inject() 驱真实请求。
 */
export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false })

  app.get('/api/health', async () => ({ status: 'ok' }))

  return app
}
