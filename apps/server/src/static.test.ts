import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { buildApp } from './app.js'
import { createFakeExecutor } from './run/fakeExecutor.js'

describe('生产 Web 的同源静态资源', () => {
  let root: string
  let app: ReturnType<typeof buildApp>

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'code-learn-web-'))
    mkdirSync(join(root, 'assets'))
    writeFileSync(join(root, 'index.html'), '<!doctype html><div id="root"></div>')
    writeFileSync(join(root, 'assets', 'index-abc123.js'), 'console.log("app")')
    writeFileSync(join(root, 'assets', 'index-def456.css'), 'body { color: red }')
    app = buildApp({ runExecutor: createFakeExecutor(), webRoot: root })
  })

  afterEach(async () => {
    await app.close()
    rmSync(root, { recursive: true, force: true })
  })

  it('根路径返回 index.html，API 仍由同一进程提供', async () => {
    const page = await app.inject({ method: 'GET', url: '/' })
    expect(page.statusCode).toBe(200)
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(page.headers['cache-control']).toBe('no-cache')
    expect(page.body).toContain('id="root"')

    const health = await app.inject({ method: 'GET', url: '/api/health' })
    expect(health.statusCode).toBe(200)
    expect(health.json()).toEqual({ status: 'ok' })
  })

  it('带 hash 的 JS/CSS 可长缓存，并给出正确的 MIME', async () => {
    const script = await app.inject({ method: 'GET', url: '/assets/index-abc123.js' })
    expect(script.statusCode).toBe(200)
    expect(script.headers['content-type']).toBe('text/javascript; charset=utf-8')
    expect(script.headers['cache-control']).toBe('public, max-age=31536000, immutable')

    const css = await app.inject({ method: 'GET', url: '/assets/index-def456.css' })
    expect(css.headers['content-type']).toBe('text/css; charset=utf-8')
  })

  it('缺失的资源是真 404，不拿 index.html 冒充脚本', async () => {
    const missing = await app.inject({ method: 'GET', url: '/assets/missing.js' })
    expect(missing.statusCode).toBe(404)
    expect(missing.body).not.toContain('id="root"')
  })

  it('未知 API 不落进 SPA fallback；未知的无扩展名前端路由回 index', async () => {
    const api = await app.inject({ method: 'GET', url: '/api/not-a-route' })
    expect(api.statusCode).toBe(404)
    const route = await app.inject({ method: 'GET', url: '/some/client/route' })
    expect(route.statusCode).toBe(200)
    expect(route.body).toContain('id="root"')
  })

  it('编码后的 .. 不能读出 webRoot 之外的文件', async () => {
    const outside = join(root, '..', 'code-learn-outside-test.txt')
    writeFileSync(outside, 'secret')
    try {
      for (const url of ['/%2e%2e/code-learn-outside-test.txt', '/..%2fcode-learn-outside-test.txt']) {
        const response = await app.inject({ method: 'GET', url })
        expect(response.statusCode).toBe(404)
        expect(response.body).not.toContain('secret')
      }
    } finally {
      rmSync(outside, { force: true })
    }
  })

  it('webRoot 缺 index.html 时启动直接失败，而不是上线一个只有 API 的半站', () => {
    expect(() =>
      buildApp({ runExecutor: createFakeExecutor(), webRoot: join(root, 'missing') }),
    ).toThrow(/前端构建产物不存在/)
  })
})
