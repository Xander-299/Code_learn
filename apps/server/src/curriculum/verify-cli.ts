import { resolve } from 'node:path'

import { DEFAULT_CURRICULUM_ROOT } from './loader.js'
import { formatVerificationReport, verificationFailed, verifyCurriculum } from './verify.js'

function rootFromArguments(argv: readonly string[]): string {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? ''
    if (arg === '--root') {
      const value = argv[index + 1]
      if (value === undefined || value === '') throw new Error('--root 后面需要题库目录')
      return resolve(value)
    }
    if (arg.startsWith('--root=')) return resolve(arg.slice('--root='.length))
  }
  return DEFAULT_CURRICULUM_ROOT
}

try {
  const report = await verifyCurriculum({ rootDir: rootFromArguments(process.argv.slice(2)) })
  process.stdout.write(`${formatVerificationReport(report)}\n`)
  if (verificationFailed(report)) process.exitCode = 1
} catch (error) {
  process.stderr.write(
    `题库门禁运行失败：${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
  )
  process.exitCode = 1
}
