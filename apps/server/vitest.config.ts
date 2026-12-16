import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      // 测试走执行器的 TypeScript 源码，不依赖先 `pnpm build` 出 dist；
      // 真沙箱的集成用例在 beforeAll 里自己构建容器要的 dist/worker.js。
      '@code-learn/executor': fileURLToPath(
        new URL('../../packages/executor/src/index.ts', import.meta.url),
      ),
      '@code-learn/runner': fileURLToPath(
        new URL('../../packages/runner/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
