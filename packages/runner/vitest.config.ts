import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      // 与 server 测试一致：直接跑执行器的 TypeScript 源码，不依赖先构建。
      '@code-learn/executor': fileURLToPath(
        new URL('../executor/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
