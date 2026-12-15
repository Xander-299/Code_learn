import { randomUUID } from 'node:crypto'

import type { FastifyInstance } from 'fastify'

import type { Curriculum } from '../curriculum/types.js'
import type { Feedback } from './contract.js'
import type { RunExecutor } from './executor.js'

/** 代码长度上限：64 KiB，按字节而不是字符算（`docs/spec.md` §5.1）。 */
export const MAX_CODE_BYTES = 64 * 1024

/**
 * `/api/run` 的请求体上限。
 *
 * 合法的 64 KiB 代码经 JSON 字符串转义最坏膨胀 6 倍（每个控制字符写成 `\uXXXX`），
 * 约 384 KiB；512 KiB 给请求体留出余量。更大的请求由 Fastify 在解析前拒绝，错误处理
 * 把它映射成与 `parseRunBody` 相同的 `413 { "error": "code_too_large" }`。
 */
const RUN_BODY_LIMIT = 512 * 1024

type RunBody = {
  exerciseId: string
  code: string
  learnerId: string
}

type ParsedBody =
  | { ok: true; value: RunBody }
  | { ok: false; statusCode: 400 | 413; error: string }

/**
 * 注册同步的 Run 端点（`docs/spec.md` §5.1 / §5.2）。
 *
 * 只做协议层的事：校验请求与 `exerciseId` 是否在题库里、生成本次 `runId`、
 * 把执行交给 `executor`。限流属于 10。
 */
export function registerRunRoute(
  app: FastifyInstance,
  executor: RunExecutor,
  curriculum: Curriculum,
): void {
  app.post(
    '/api/run',
    {
      bodyLimit: RUN_BODY_LIMIT,
      errorHandler: (error, _request, reply) => {
        // Fastify 在进 handler 之前就拒绝超大的请求体：响应体必须与 parseRunBody 一致，
        // 否则「代码超过 64 KiB」在 1 MiB 附近会悄悄换一种错误形状。
        if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
          return reply.code(413).send({ error: 'code_too_large' })
        }
        if (error.code === 'FST_ERR_CTP_INVALID_JSON_BODY') {
          return reply.code(400).send({ error: 'invalid_request' })
        }
        return reply.send(error)
      },
    },
    async (request, reply) => {
      const parsed = parseRunBody(request.body)
      if (!parsed.ok) {
        return reply.code(parsed.statusCode).send({ error: parsed.error })
      }

      if (!curriculum.exercises.has(parsed.value.exerciseId)) {
        return reply.code(404).send({ error: 'exercise_not_found' })
      }

      const runId = randomUUID()

      try {
        return await executor.execute({ runId, ...parsed.value })
      } catch (error) {
        // 平台自己出了问题也要返回完整 **Feedback**：状态是 `test_error`，绝不是 `test_failed`。
        app.log.error({ err: error, runId }, '执行器调用失败')
        const failure: Feedback = {
          runId,
          status: 'test_error',
          diagnostics: [],
          stdout: '',
          stderr: '',
          tests: [],
          truncated: { stdout: false, stderr: false },
          durationMs: 0,
          toolchain: '',
        }
        return failure
      }
    },
  )
}

/** 校验请求体并落实 64 KiB 上限。不认识的字段忽略，纪律与规格示例保持一致。 */
export function parseRunBody(body: unknown): ParsedBody {
  if (!isRecord(body)) {
    return { ok: false, statusCode: 400, error: 'invalid_request' }
  }

  const { exerciseId, code, learnerId } = body

  if (typeof exerciseId !== 'string' || exerciseId.trim() === '') {
    return { ok: false, statusCode: 400, error: 'invalid_request' }
  }
  if (typeof learnerId !== 'string' || learnerId.trim() === '') {
    return { ok: false, statusCode: 400, error: 'invalid_request' }
  }
  if (typeof code !== 'string') {
    return { ok: false, statusCode: 400, error: 'invalid_request' }
  }
  if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    return { ok: false, statusCode: 413, error: 'code_too_large' }
  }

  return { ok: true, value: { exerciseId, code, learnerId } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
