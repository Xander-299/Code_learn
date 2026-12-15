/**
 * 一次子进程调用的原始捕获，是解析缝的全部输入。
 *
 * 解析器只看这三样：进程吐出的文本、退出码、以及它是否被信号杀死。它不认识 docker，
 * 也不认识 cargo 是怎么被调起来的——这份无知正是解析缝能在没有容器的 CI 里跑的原因。
 */
export interface PhaseCapture {
  /** 进程的 stdout，按原样收下，不做任何预处理。 */
  stdout: string
  /** 正常退出时的退出码；被信号杀死或拿不到时是 null。 */
  exitCode: number | null
  /** 被信号杀死时的信号名（例如 `SIGKILL`）；正常退出时是 null。 */
  signalCode: string | null
}
