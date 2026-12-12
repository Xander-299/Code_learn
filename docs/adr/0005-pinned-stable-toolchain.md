# 锁定一个具体的 stable Rust 版本

**Execution Sandbox** 里的工具链是某个**具体的** stable 版本，不跟随最新 stable 自动升级。

题库是一门断言艺术：全部 30 个**Exercise** 的**Reference Solution** 与**Hidden Test** 都是在某一个具体编译器上被验证过的。跟随最新 stable 会让题库在某个升级日悄悄腐烂——新版可能改了**Diagnostic**的措辞或 lint 的默认值，而测试仍然全绿，学员看到的报错却变成了另一套。这种腐烂没有告警，只有困惑。

升级因此是一个**显式动作**：换版本、重跑全量门禁、修好因此坏掉的题。

## Considered Options

- **自动跟随最新 stable**：被否决，腐烂是静默的。
- **让学员选 stable / beta / nightly**：被否决。这是 Rust Playground 的形态，对「探索编译器」有价值，对「学语言」只是噪音。

## Consequences

学员在平台上看到的诊断措辞，可能与网上最新的 Rust 教程或文档有出入。这是可接受的代价，而且它比「题库在某个周二早上悄悄失效」好得多。
