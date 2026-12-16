import { createReadStream, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

/**
 * 同源部署的静态前端（`docs/spec.md` §8）：生产 Web 进程同时提供 `apps/web/dist`
 * 与 `/api/*`。开发时仍由 Vite 提供页面，所以只有传了 `webRoot` 才注册这些路由。
 */
export function registerStaticSite(app: FastifyInstance, webRoot: string): void {
  const root = resolve(webRoot)
  const indexPath = resolve(root, 'index.html')
  if (!isFile(indexPath)) {
    throw new Error(`前端构建产物不存在：${indexPath}（先跑 pnpm --filter @code-learn/web build）`)
  }

  const serve = async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    const url = request.url.split('?')[0] ?? '/'
    if (url === '/api' || url.startsWith('/api/')) return reply.code(404).send({ error: 'not_found' })

    const wildcard = (request.params as Record<string, string | undefined>)['*'] ?? ''
    const relative = wildcard.replace(/^\/+/, '')
    if (relative.includes('\0')) return reply.code(400).send({ error: 'bad_path' })

    let target = resolve(root, relative)
    if (target !== root && !target.startsWith(`${root}${sep}`)) {
      return reply.code(404).send({ error: 'not_found' })
    }

    if (!isFile(target)) {
      // 只有无扩展名的客户端路由才回 index.html；缺失的 .js / .css 必须是真 404，
      // 否则浏览器会把一份 HTML 当成脚本解析，错误信息会离真正的原因很远。
      if (extname(relative) !== '') return reply.code(404).send({ error: 'not_found' })
      target = indexPath
    }

    const type = CONTENT_TYPES[extname(target).toLowerCase()] ?? 'application/octet-stream'
    const isHashedAsset = relative.startsWith('assets/')
    reply
      .header('Content-Type', type)
      .header('X-Content-Type-Options', 'nosniff')
      .header(
        'Cache-Control',
        isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      )
    return reply.send(createReadStream(target))
  }

  app.get('/', serve)
  app.get('/*', serve)
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}
