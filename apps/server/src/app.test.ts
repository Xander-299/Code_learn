import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { buildApp } from './app.js'

describe('API 骨架', () => {
  let app: ReturnType<typeof buildApp>

  beforeEach(() => {
    app = buildApp()
  })

  afterEach(async () => {
    await app.close()
  })

  it('GET /api/health 返回 200 与健康状态', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok' })
  })

  it('未注册的路径对调用方表现为 404', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/not-a-route' })

    expect(response.statusCode).toBe(404)
  })
})
