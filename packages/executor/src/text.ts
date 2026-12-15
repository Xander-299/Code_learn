/**
 * 包内的文本小工具：解析缝、协议缝与驱动层共用，免得 `excerpt` / `messageOf` 各写一份
 * 之后悄悄漂移（上限、trim 行为各不一样）。
 */

/** 从抛出的值里取出人读的说明：`Error` 取 `message`，其它一律 `String`。 */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 把一段文本压成 `limit` 个字符以内的摘录：超长就在 `limit` 处切开并加省略号。
 * 不 trim——需要去掉首尾空白的调用方自己先 trim（驱动层对 docker 的 stderr 就是这么做的）。
 */
export function excerpt(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}…`
}
