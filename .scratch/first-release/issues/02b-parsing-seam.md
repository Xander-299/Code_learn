# 02b: 解析缝——录制输出变成 Feedback

**What to build:** 一个新的执行器 workspace 包，里面是一组纯函数：把 `cargo --message-format=json` 的 JSON 流变成 **Diagnostic** 列表（结构化字段加编译器原文），把 libtest 的文本输出变成逐条 **Hidden Test** 结果，再合成一份 **Feedback**。测试吃的是 02a 录下来的真输出，所以它在没有容器的 CI 里也跑得动——这是本项目唯一能在 CI 里守住「解析不出错」的地方，而解析逻辑恰恰是 bug 聚集地。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「测试结果的解析」一节、Testing Decisions 的「解析缝」一条。

**Blocked by:** 02a

**Status:** ready-for-agent

- [ ] 编译失败的样例 → `compile_error`，每条 **Diagnostic** 同时带级别、错误码、行列与编译器原文
- [ ] 全绿样例 → `passed`，逐条测试带名字与通过状态
- [ ] 失败样例 → `test_failed`，能指出是哪一条，并带 panic 文本
- [ ] 解析不了的输出（格式损坏、进程被信号杀死）→ `test_error`，绝不猜成 `test_failed`
- [ ] 响应契约里 `truncated` 有位置，且不因走的是哪条解析路径而丢失
- [ ] 一条命令能把某个样例文件变成 Feedback JSON 打印出来（这就是这张工单的演示）
- [ ] 全部测试不依赖容器与真编译器，CI 可跑；样例与工具链版本对应
- [ ] 术语一律用 **Feedback** / **Diagnostic** / **Hidden Test**，不引入同义词
