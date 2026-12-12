# 01: 工程骨架与第一道题上场

**What to build:** 打开浏览器能看到一道 **Exercise** 的 **Goal** 与 **Starting Code**。同时把这层地基立起来：跨包的工作区结构、TypeScript 配置、测试框架、以及跑测试的 CI。后面每张工单都踩在这层上，所以这层要先立稳而不是先立快。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 一条命令能启动前后端开发环境，改动即时生效
- [ ] 浏览器某个页面显示一道硬编码 **Exercise**（暂时不从题库加载）的 **Goal** 与 **Starting Code**
- [ ] 页面已具备三栏骨架：左（**Goal**）、中（单文件编辑器，Rust 语法高亮）、右（**Feedback** 面板占位）
- [ ] 测试框架能跑，至少有一条真实断言（不是 `assert true`）
- [ ] CI 在 push 时执行测试与类型检查
- [ ] 命名一律使用 `GLOSSARY.md` 里的术语，不引入同义词
