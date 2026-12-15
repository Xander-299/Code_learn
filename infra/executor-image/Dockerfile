# 执行器工具链镜像（工单 02a）
#
# 镜像里钉死两样东西，都不跟随最新 stable：
#   rust 1.83.0  —— ADR 0005：题库的 Reference Solution 与 Hidden Test 只在某一个具体
#                   编译器上被验证过，升级是显式动作，不是自动跟随。
#   node 26.15.0 —— 规格「形态与边界」：容器内的 worker 用 Node 写（ADR 0007）。
#
# 基础镜像按 tag 钉住（rust 的 patch 号就是 1.83.0，node tag 带全 semver），
# 构建时观察到的 digest 记在 README.md；docs/setup/smoke-rust.sh 会断言镜像内
# rustc 与 node 的实际版本，所以 tag 即便被人重推，版本漂移也拦得住。
#
# 构建（在 WSL 的 Ubuntu 里跑；不要在 /mnt/d 上构建）：
#   docker build -t code-learn/executor:rust1.83.0-node26.15.0 infra/executor-image
#
# 自证（一条命令，退出码 0 即全部成立）：
#   sh docs/setup/smoke-rust.sh

FROM rust:1.83-slim-bookworm

# Node 运行时从官方镜像拷进来，而不是在构建期跑 NodeSource 的 setup_26.x：
# 后者拿的是「当前 26.x 里最新的那个」，正好是这里要避免的跟随。两个基础镜像同为
# bookworm，拷一个自带的 node 可执行文件即可（不装 npm —— worker 只用标准库）。
COPY --from=node:26.15.0-bookworm-slim /usr/local/bin/node /usr/local/bin/node

# G7 在同一个锁定工具链里跑 `cargo fmt --check` 与 `cargo clippy -- -D warnings`。
# rust:1.83-slim 默认不带这两个组件；版本跟随 FROM 钉死的 1.83.0，不额外选择工具链。
RUN rustup component add clippy rustfmt

# 非 root 运行（规格「沙箱加固」）。uid/gid 固定成 10001，宿主的 --user 才有稳定的对照值。
RUN groupadd --gid 10001 runner \
 && useradd --uid 10001 --gid 10001 --create-home --shell /bin/sh runner \
 && mkdir -p /work \
 && chown runner:runner /work

USER 10001:10001

# 构建目录：跨 Run 复用的增量编译状态就落在这里（规格「worker 生命周期」）。
# 运行时由 packages/executor 的驱动层用只读根文件系统 + 可写的 tmpfs 顶掉它，所以这里只需保证目录存在且属于 runner。
WORKDIR /work
