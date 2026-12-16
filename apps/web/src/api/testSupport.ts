/** 前端网络测试用的最小 Response 替身；`Retry-After` 按大小写不敏感读取。 */
export function jsonResponse(body: unknown, retryAfter?: string) {
  return {
    ok: true,
    status: 200,
    headers: {
      get(name: string) {
        return name.toLowerCase() === 'retry-after' ? (retryAfter ?? null) : null
      },
    },
    json: async () => body,
  }
}
