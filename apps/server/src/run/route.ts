import { randomUUID } from 'node:crypto'

import type { FastifyInstance } from 'fastify'

import type { Curriculum, ExerciseDocument } from '../curriculum/types.js'
import { RunAdmission } from './admission.js'
import { emptyFeedback, type Feedback } from './contract.js'
import type { RunExecutor } from './executor.js'

/** 代码长度上限：64 KiB，按字节而不是字符算（`docs/spec.md` §5.1）。 */
export const MAX_CODE_BYTES = 64 * 1024

/** 匿名标识长度上限。前端给的是 UUID；这个上限只防把不可信输入原样写进日志和缓存键。 */
export const MAX_LEARNER_ID_LENGTH = 128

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
 * 把执行交给 `executor`，并在 HTTP 边界按状态附上或剥离 **Sample Solution**。
 * 限流、排队与请求级超时由 `admission` 管（10）。
 */
export function registerRunRoute(
  app: FastifyInstance,
  executor: RunExecutor,
  curriculum: Curriculum,
  admission: RunAdmission = new RunAdmission(),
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

      const exercise = curriculum.exercises.get(parsed.value.exerciseId)
      if (exercise === undefined) {
        return reply.code(404).send({ error: 'exercise_not_found' })
      }

      const runId = randomUUID()

      const rate = admission.consumeRateLimit(parsed.value.learnerId)
      if (!rate.allowed) {
        // 浏览器会在 `Retry-After` 之后自动重试；HTTP 仍返回一份完整、可区分状态的 Feedback。
        const retryAfterSeconds = Math.max(1, Math.ceil(rate.retryAfterMs / 1000))
        return reply
          .header('Retry-After', String(retryAfterSeconds))
          .send(emptyFeedback(runId, 'quota'))
      }

      try {
        const feedback = await admission.execute({
          runId,
          learnerId: parsed.value.learnerId,
          execute: () => executor.execute({ runId, ...parsed.value }),
          cancel: () => executor.cancel?.(runId),
        })
        return completeFeedback(feedback, exercise)
      } catch (error) {
        // 平台自己出了问题也要返回完整 **Feedback**：状态是 `test_error`，绝不是 `test_failed`。
        app.log.error({ err: error, runId }, '执行器调用失败')
        return platformFailure(runId)
      }
    },
  )
}

/**
 * 把题库里的 **Reference Solution** 在全部通过的那次响应里以 **Sample Solution** 的身份附上
 * （`docs/spec.md` §5.2）。其它五种状态即使执行器误带了字段，也在 HTTP 边界剥掉。
 * 题库加载时已经要求每题有非空 `--solution--`，所以这里不再做缺解答的降级改写。
 */
function completeFeedback(
  feedback: Feedback,
  exercise: ExerciseDocument,
): Feedback {
  if (feedback.status !== 'passed') {
    if (feedback.sampleSolution === undefined) return feedback
    const sanitized: Feedback = { ...feedback }
    delete sanitized.sampleSolution
    return sanitized
  }

  return { ...feedback, sampleSolution: exercise.solution }
}

function platformFailure(runId: string): Feedback {
  return emptyFeedback(runId, 'test_error')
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
  if (
    typeof learnerId !== 'string' ||
    learnerId.trim() === '' ||
    learnerId.length > MAX_LEARNER_ID_LENGTH
  ) {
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
