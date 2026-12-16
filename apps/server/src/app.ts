import Fastify, { type FastifyInstance } from 'fastify'

import { loadCurriculum } from './curriculum/loader.js'
import { registerCurriculumRoutes } from './curriculum/routes.js'
import type { Curriculum } from './curriculum/types.js'
import { RunAdmission, type RunAdmissionOptions } from './run/admission.js'
import type { RunExecutor } from './run/executor.js'
import { createRealExecutor, type RealExecutorOptions } from './run/realExecutor.js'
import { registerRunRoute } from './run/route.js'
import { registerStaticSite } from './static.js'

export type AppOptions = {
  logger?: boolean
  /** 03 的契约测试注入确定性假执行器；不传时用 02f 的真执行器。 */
  runExecutor?: RunExecutor
  /** 真执行器的配置（镜像、空闲回收、每个 Run 的记录回调）。只在没有注入 `runExecutor` 时用。 */
  realExecutor?: Omit<RealExecutorOptions, 'curriculum'>
  /** 题库；不传时从 `curriculumRoot` 加载。测试可以注入内存里的题库。 */
  curriculum?: Curriculum
  /** 题库根目录；默认是仓库里的 `curriculum/zh`。 */
  curriculumRoot?: string
  /** 限流窗口、请求时限与全局/单 Learner 并发上限；默认见 `run/admission.ts`。 */
  admission?: RunAdmissionOptions
  /** 静态前端构建目录（`apps/web/dist`）。只在生产 Web 进程里传；测试可指到临时目录。 */
  webRoot?: string
}

/**
 * 组装 API。不监听端口，测试可以直接用 inject() 驱真实请求。
 *
 * 生产入口不注入 `runExecutor`，默认接的是 02f 交付的真执行器；每次 Run 的耗时与冷/热
 * 路径通过 Fastify 的日志记下来（`logger: true` 时可见）。
 */
export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false })

  const curriculum = options.curriculum ?? loadCurriculum(options.curriculumRoot)

  const executor =
    options.runExecutor ??
    createRealExecutor({
      ...options.realExecutor,
      curriculum,
      recordRun:
        options.realExecutor?.recordRun ??
        ((record) => {
          app.log.info(record, 'run')
        }),
    })

  app.get('/api/health', async () => ({ status: 'ok' }))
  registerCurriculumRoutes(app, curriculum)
  registerRunRoute(app, executor, curriculum, new RunAdmission(options.admission))
  if (options.webRoot !== undefined) registerStaticSite(app, options.webRoot)

  if (executor.close !== undefined) {
    app.addHook('onClose', async () => {
      await executor.close?.()
    })
  }

  return app
}
