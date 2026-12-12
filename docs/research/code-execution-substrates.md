# Code-execution substrates for a server-side Rust sandbox

Research notes for the fixed decision recorded in [ADR 0002](../adr/0002-real-toolchain-in-server-sandbox.md): learner code is compiled and run **server-side, in an isolated sandbox, with the real `rustc`/`cargo`**.

**Status of the evidence.** Everything below was read from first-party sources (project repositories, their source files, their docs sites, CVE records, crates.io). Two caveats you should carry while reading:

- The web-search backend in this session was unavailable (provider billing error), so sources were located by direct URL rather than by search. A few claims that would normally be settled by a benchmark post or a blog I could not reach are marked **[uncertain]**.
- Figures are labelled **measured / production-reported** (someone published a number) versus **estimate** (mine, derived from configuration values). Estimates are mine and are not evidence.

---

## 1. Comparison table (options 1–4)

| Option | Isolation strength | Startup cost | Operational complexity | Rust support | Key caveat |
| --- | --- | --- | --- | --- | --- |
| **Rust Playground** (`rust-lang/rust-playground`) — Docker container per session, `docker run` with `--cap-drop=ALL --net none --memory 512m --memory-swap 640m --pids-limit 512 --oom-score-adj 1000` | Medium. Shared host kernel; container isolation + dropped caps + no network. Project's own security note says "unprivileged, sandboxed Docker container with no network access" | Container start ~1 s (measured for a trivial `docker run`; see §2). Amortised to ~0 because containers are kept warm per WebSocket session (60 s idle timeout) | Medium: needs a Docker daemon, prebuilt per-channel images, and a coordinator/worker RPC layer | Full: real `cargo`/`rustc`, debug+release, stable/beta/nightly, clippy, rustfmt, miri, ~top-100 crates prebuilt | Not a reusable service; you inherit the whole architecture. 512 MiB and no disk quota. 10 s soft request timeout is too tight for heavier learner code |
| **Browser WASM** (`wasm32` host toolchain) | N/A (client machine runs the code) | N/A | Low if it existed | **Not viable as of 2025-2026**: no officially supported `rustc`/`cargo` *host* for any `wasm32` target (see §3) | Does not produce real linker output, cannot run proc macros, cannot give the diagnostics you need. See "What this implies" |
| **Piston** (`engineer-man/piston`) | Medium-low. [Isolate](https://www.ucw.cz/moe/isolate.1.html) inside Docker: namespaces, chroot, per-submission unprivileged UID, cgroups. **Official run command uses `--privileged`** | Container is long-lived; per-job cost is isolate fork/exec (~ms, **[uncertain]**) | Low-medium: Docker + compose + Node ≥ 15 + cgroup v2 only (`cgroup v1` must be disabled) | Yes: `packages/rust` exists; `rust` is in the supported-language list. Exact toolchain version **[uncertain]** | Privileged containers; memory limit defaults to `-1` (unlimited); 3 s run cap and 1024-char stdout cap are far too small for Rust compile output; public API closed to new users since 2026-02-15 |
| **Judge0 CE** (`judge0/judge0`) | Medium-low. Same [Isolate](https://www.ucw.cz/moe/isolate.1.html) technology; **both `server` and `worker` containers run `privileged: true`** | Long-lived workers; per-job cost is isolate setup, plus a queue hop (Postgres+Redis+Resque) | High: Rails app + Postgres 16 + Redis 7 + workers; the heaviest of the three to operate | Yes (90+ languages). Exact Rust version **[uncertain]** | Default limits unusable for Rust (`MEMORY_LIMIT` 128 000 KB, `CPU_TIME_LIMIT` 5 s); two CVSS-10.0 symlink sandbox escapes fixed only in 1.13.1; GPLv3 |
| **Docker + seccomp/AppArmor + read-only rootfs + no network** | Medium. Shared kernel: the escape surface is the kernel itself; Docker's default seccomp profile is explicitly "moderately protective", blocking ~44 of 300+ syscalls | ~1.19 s for `docker run` of an empty container (**measured**, §2) | Low-medium: familiar tooling, but you must supply the orchestrator, warm pool, and per-job writable build dir | Yes, and it is what the Playground actually ships | Weaker isolation than a VM for hostile multi-tenant code; writable build dir + `/proc` must be granted, so "read-only rootfs" is only the root |
| **nsjail** | Medium-high for a shared-kernel design: namespace set (UTS/MOUNT/PID/IPC/NET/USER/CGROUPS/TIME), `chroot`/`pivot_root`, Kafel seccomp-bpf allowlists, cgroup v1/v2 memory+pid+CPU, rlimits, optional `PR_SET_MDWE`, optional core scheduling | fork/exec scale, ~ms (**[uncertain]** — no published number found) | Medium: one binary, protobuf configs, but needs `CAP_SYS_ADMIN`/root (inside Docker: `--privileged`) | Yes; it is the standard wrapper for exactly this workload | Still the host kernel underneath. Kernel ≥ 6.3 for MDWE, ≥ 5.14 for core scheduling. Requires careful `/proc` + tmpfs mounts |
| **gVisor (`runsc`)** | High. User-space kernel reimplements the syscall surface; the kernel attack surface is not directly reachable | 1 144 ms (`runsc`, empty container via Docker) vs 1 193 ms (`runc`) — **measured**, i.e. marginal cost over Docker is small; lower with `runsc do`/direct OCI | Medium: install `runsc` as a containerd/Docker runtime; app-compat testing needed | Yes: CPU execution is native (no emulation), `/proc` and tmpfs work, writable dirs work. Syscall- and FS-heavy phases are slower | Structural overhead: extra fixed memory per sandbox and syscall interception cost; the project says compatibility gaps exist and `ptrace` platform is the slowest (their benchmarks use ptrace; systrap is recommended) |
| **Firecracker microVM** | Highest practical: KVM hardware virtualization, 5 emulated devices, `jailer` as a second barrier | **< 125 ms boot**, **< 5 MiB overhead per VM**, up to **150 microVMs/s/host** (vendor-reported) | Highest: guest kernel + rootfs images, snapshot/restore or warm pools, vsock networking, one VM per job | Yes — a full Linux guest means proc, linkers, and file layout behave exactly like a normal build box | Needs `/dev/kvm` (no nested virt on many cloud hosts); you are building a mini cloud. Per-VM image/rootfs management is the real cost |

---

## 2. Concrete numbers, with sources

### 2.1 Rust Playground — how it actually executes code

The current Playground is not the old "one container per request" design; it is a **coordinator + in-container worker** design:

- Architecture: "A React frontend communicates with an Axum backend. Docker containers are used to provide the various compilers and tools as well as to help isolate them." — [README](https://github.com/rust-lang/rust-playground/blob/main/README.md)
- The UI process spawns `docker run … <channel-image> worker /playground`, then speaks bincode over the container's stdin/stdout; inside the container the `worker` process spawns `cargo` as child processes and streams stdout/stderr back — [`compiler/base/orchestrator/src/coordinator.rs`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/coordinator.rs), [`…/worker.rs`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/worker.rs)
- **Sandbox flags** (`basic_secure_docker_command`), measured from source:

  ```text
  docker run --platform linux/amd64 --cap-drop=ALL --net none \
    --memory 512m --memory-swap 640m --pids-limit 512 --oom-score-adj 1000
  ```

- **No network**: "There is no network connection between the compiler container and the outside world." — [README](https://github.com/rust-lang/rust-playground/blob/main/README.md#resource-limits). The container's `/etc/passwd` and `/etc/shadow` are prefixed with a security notice telling visitors it is "an unprivileged, sandboxed Docker container with no network access" — [`security_notice.txt`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/security_notice.txt), injected in the [`Dockerfile`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/Dockerfile)
- **Disk**: explicitly *no* disk quota; the README recommends running the server with a space-limited temp directory and notes "One bad actor may fill up this shared space".
- **Output cap**: each stream is capped at 640 KiB (`OUTPUT_BYTE_LIMIT = 640 * 1024`) and the process is killed past that — [`worker.rs`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/worker.rs)
- **Timeouts** (production defaults):
  | Value | Default | Source |
  | --- | --- | --- |
  | HTTP request soft timeout | **10 s** (`DOCKER_PROCESS_TIMEOUT_SOFT`) | [`ui/src/server_axum.rs`](https://github.com/rust-lang/rust-playground/blob/main/ui/src/server_axum.rs) |
  | Container idle timeout (reuse window) | **60 s** | [`ui/src/main.rs`](https://github.com/rust-lang/rust-playground/blob/main/ui/src/main.rs) |
  | WebSocket handshake timeout | 5 s | same |
  | WebSocket session timeout | **45 min** | same |
  | Idle-shutdown / shutdown timeouts | 5 s / 5 s | same |
  | Stale-execution GC interval | 30 s | [`ui/src/server_axum/websocket.rs`](https://github.com/rust-lang/rust-playground/blob/main/ui/src/server_axum/websocket.rs) |
  | "Slow job" log threshold | 60 s of CPU time | same |
- **Concurrency defaults per instance**: `DEFAULT_COORDINATORS_LIMIT = 25` (container slots) and `DEFAULT_PROCESSES_LIMIT = 10` (concurrent compiler/child processes), overridable via `PLAYGROUND_COORDINATORS_LIMIT` / `PLAYGROUND_PROCESSES_LIMIT` — [`ui/src/main.rs`](https://github.com/rust-lang/rust-playground/blob/main/ui/src/main.rs), enforced by semaphores in [`coordinator/limits.rs`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/coordinator/limits.rs). **This is the single most useful production data point for capacity planning: a playground instance is deliberately sized for ~10 simultaneous compiles.**
- **Cargo registry caching strategy** — done at *image build time*, not at request time ([`compiler/base/Dockerfile`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/Dockerfile)):
  1. `rustup` installs the channel with `--profile minimal`, `--target wasm32-unknown-unknown`, components `rustfmt`, `clippy`, `rust-src` (and `miri` on nightly).
  2. A `Cargo.toml` listing the supported crates is copied in together with `crate-information.json`, then **`cargo fetch`** — so every crate source is already in the image's registry cache. (The README describes the set as "the top 100 popular crates … crates that are part of the Rust Cookbook and all of their dependencies".)
  3. Then **`cargo build`, `cargo build --release`, `cargo clippy`** are run against that manifest, so *compiled dependency artifacts* (not just sources) are baked into the image's target directory. `src/*.rs` is removed afterwards.
  4. The worker itself is built with `cargo-chef` to keep its own dependency layer cached.
  - The list of usable crates is served from `crate-information.json` via `/meta/crates`.

**Cold-start / compile latencies.** I found **no published benchmark** of Playground request latency, so:

- **[uncertain]** first compile in a fresh process for a hello-world `bin` crate: order of **1–3 s** wall on a modern host (rustc front-end + codegen + link with a cold target dir).
- **[uncertain]** compile with prebuilt dependencies and a warm target dir: order of **0.3–1.0 s**.
- Container start adds roughly **1 s** if the container is not warm (see §2.4's measured `docker run` numbers), which is precisely why the Playground keeps a container alive for 60 s per session and GCs it after 30 s.
- The only hard numbers the project publishes about its own envelope are the ones above: 10 s soft timeout, 512 MiB / 640 MiB, 512 pids, 640 KiB output, 10 concurrent processes.

### 2.2 In-browser Rust: what the official docs actually say

- **There is no `wasm32` host toolchain.** The rustc book's platform-support matrix lists `wasm32-unknown-unknown`, `wasm32-wasip1/p2/p3`, `wasm32v1-none` (and `wasm64-*`) under **Tier 2 *without* host tools** or Tier 3, while "with host tools" tiers list only native OS targets (`x86_64-unknown-linux-gnu`, `aarch64-apple-darwin`, `aarch64-unknown-linux-gnu`, `x86_64-pc-windows-msvc`, …). Host tools = `rustc` and `cargo` run natively. — [Platform Support, rustc book](https://doc.rust-lang.org/nightly/rustc/platform-support.html)
  - Consequence: shipping `cargo`/`rustc` in a browser tab means building an *unsupported* host, i.e. carrying a fork of the compiler rather than the official toolchain ADR 0002 requires.
- **The canonical online Rust environment chose server-side.** The Playground compiles in Docker containers, not in the browser (§2.1), and its `wasm` support is an *output* target: `CompileTarget::Wasm` runs `cargo wasm -o compilation`, with `cargo-wasm` baked into the image — [`coordinator.rs`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/coordinator.rs), [`Dockerfile`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/Dockerfile). "Rust in the browser" in practice means *compile to wasm on a server, run the artifact in the browser*.
- **rust-analyzer is available as a library, which is the realistic browser-side story.** `ra_ap_ide` is published on crates.io for exactly this ("IDE-centric APIs for rust-analyzer"), version 0.0.370 as of 2026-12-07, MIT/Apache-2.0 — [crates.io `ra_ap_ide`](https://crates.io/crates/ra_ap_ide). That gives you in-editor type/borrow-check-style feedback without a toolchain, but it produces **no linked binary and no test results**, so it cannot satisfy the "hidden test pass/fail" requirement.
- **Hard blockers** (derived from the above, with the mechanism):
  1. **No supported wasm host** for `rustc`/`cargo` (see the platform matrix).
  2. **Proc macros must be executed at compile time** — they are native dynamic libraries (`proc-macro` crate type) loaded by the compiler; a `wasm32` host has no `dlopen` and no native ABI to load them into. Any crate with a proc-macro dependency (serde derives, clap, …) stops working.
  3. **Linker**: `rustc` shells out to a system linker (`cc`/`rust-lld`) and libc; in the browser you must supply that entire chain, which is why WASI toolchains want a WASI-flavoured `cc` and a real filesystem.
  4. **Filesystem/process model**: `cargo` needs a writable target dir, subprocess spawning and env, and rustc needs `/proc`-ish facilities; browsers give you an async virtual FS and no processes.
  5. **Compile time and artifact size**: rustc+LLVM in wasm plus a crate graph is a very large download and a very slow first compile. **[uncertain]** on any specific figure — I did not find a published measurement.
- **[uncertain]** The brief asks for concrete "rustc-in-WASM" projects and their stated limitations. I could not verify any maintained one from first-party sources in this session (no search backend). Treat the existence of a usable browser `rustc` as unproven, and note that upstream's own support matrix does not list one.

### 2.3 Self-hosted execution APIs

**Piston** ([`engineer-man/piston`, MIT](https://github.com/engineer-man/piston)):

- Sandboxing: "Piston uses [Isolate](https://www.ucw.cz/moe/isolate.1.html) inside Docker as the primary mechanism for sandboxing… The API writes any source code and executes it inside an Isolate sandbox." — [readme](https://github.com/engineer-man/piston/blob/master/readme.md)
- Isolation mechanism: "Linux namespaces, chroot, multiple unprivileged users, and cgroup"; hardening list: outgoing network disabled by default, **max processes 256**, **max files 2048**, temp space cleaned per execution, per-submission UID, per-submission namespaces, **3 s default runtime cap**, memory cap, **stdout capped at 1024 characters**, SIGKILL for misbehaving code — same readme.
- **Defaults** (API parameters, same readme): `compile_timeout` 10 000 ms, `run_timeout` 3 000 ms, `compile_cpu_time` 10 000 ms, `run_cpu_time` 3 000 ms, `compile_memory_limit` **-1 (no limit)**, `run_memory_limit` **-1 (no limit)**.
- Self-hosting requirements: Docker, Docker Compose, Node ≥ 15, and **cgroup v2 enabled with cgroup v1 disabled**; the "Just Piston" install path is `docker run --privileged … ghcr.io/engineer-man/piston`. Note `--privileged`.
- Language breadth: ~90 entries in the readme list, including `rust`, `llvm_ir`, `zig`, `nim`, `kotlin`, `scala`. A `packages/rust` build directory exists in the repo ([packages listing](https://github.com/engineer-man/piston/tree/master/packages)).
- Rust toolchain version: **[uncertain]** — the running version is only discoverable at runtime via `GET /api/v2/runtimes`.
- Licensing/cost: MIT for the software. **The public API is no longer freely available** — "The Piston API is no longer freely available to the public (as of Feb 15, 2026)… Authorization is only granted for good cause non-commercial educational projects", with an explicit exclusion list — [readme](https://github.com/engineer-man/piston/blob/master/readme.md).

**Judge0 CE** ([`judge0/judge0`, GPLv3](https://github.com/judge0/judge0)):

- Sandboxing: Isolate-based; "Judge0 uses isolate as a sandboxing environment. Almost all of the options you see here can be mapped to one of the options that isolate provides." — [`judge0.conf`](https://github.com/judge0/judge0/blob/master/judge0.conf)
- **Defaults** (same file): `CPU_TIME_LIMIT` **5 s** (max custom 15), `CPU_EXTRA_TIME` 1 s (max 5), `WALL_TIME_LIMIT` **10 s** (max 20), `MEMORY_LIMIT` **128 000 KB** (max custom 512 000 KB), `STACK_LIMIT` 64 000 KB (max 128 000), `MAX_PROCESSES_AND_OR_THREADS` **60** (max 120), `MAX_FILE_SIZE` 1 024 KB (max 4 096), `NUMBER_OF_RUNS` 1, `ENABLE_NETWORK` **false**, worker `COUNT` default **2 × nproc**, `MAX_QUEUE_SIZE` 100.
- Deployment: `docker-compose.yml` defines `server` and `worker` (both `privileged: true`, image `judge0/judge0`), plus `postgres:16.2` and `redis:7.2.4` — [docker-compose.yml](https://github.com/judge0/judge0/blob/master/docker-compose.yml). Config comes from a single `judge0.conf` mounted read-only.
- Language breadth: "Support for 90+ languages", including multi-file projects and custom compiler options — [README](https://github.com/judge0/judge0/blob/master/README.md).
- Rust: supported in practice (90+ languages, and Rust has been a standard Judge0 language); exact toolchain version **[uncertain]**.
- **Security posture**: CVE-2024-28185 — "Judge0 vulnerable to Sandbox Escape via Symbolic Link", CVSS **10.0**, affects ≤ 1.13.0; an attacker pre-creates a symlink at the `run_script` path so Judge0's own `f.write` overwrites an arbitrary host file, giving code execution outside the sandbox — [CVE record](https://cveawg.mitre.org/api/cve/CVE-2024-28185). CVE-2024-28189 — "Sandbox Escape Patch Bypass via chown running on Symbolic Link", CVSS **10.0**, "fixed in 1.13.1" — [CVE record](https://cveawg.mitre.org/api/cve/CVE-2024-28189). Both are bugs in the *harness*, not in Isolate; the lesson generalises: the code that writes learner files inside the sandbox is the soft spot.
- Cost: GPLv3 self-host is free; a managed SaaS tier exists ([judge0.com](https://judge0.com), pricing **[uncertain]**).

### 2.4 Isolation options — measured startup and overhead

- **gVisor benchmark data** (published CSVs, GCE `n1-standard-4` broadwell, Debian 9, kernel 4.19, all tests on the `ptrace` platform):

  | runtime | app | startup_time_ms |
  | --- | --- | --- |
  | runc | `startup.empty` | **1 193** |
  | runsc | `startup.empty` | **1 144** |
  | runc | `startup.node` | 2 558 |
  | runsc | `startup.node` | 2 442 |
  | runc | `startup.ruby` | 2 530 |
  | runsc | `startup.ruby` | 2 456 |

  Source: [gVisor performance guide](https://gvisor.dev/docs/architecture_guide/performance/) and its raw data [startup.csv](https://gvisor.dev/performance/startup.csv). Read this carefully: the guide says "most of the time overhead above is associated Docker itself… To avoid these costs with `runsc`, you may also consider using `runsc do` mode or invoking the OCI runtime directly." So ~1.2 s is **Docker's** container-start cost in 2018-era conditions; gVisor's *marginal* cost on startup is negligible. Also measured there: no CPU cost (code runs natively, `sysbench.cpu` parity), no raw memory-access cost, but a fixed per-sandbox memory overhead and real per-syscall cost (the guide calls the syscall and FS costs "structural" and network "implementation costs"). `ptrace` is the slowest platform; systrap is recommended.
- **Firecracker** (vendor-reported): "Boot in **<125ms**. Create up to **150 microVMs per second per host**." "**<5 MiB overhead per VM**." "Only 5 emulated devices" (virtio-net, virtio-block, virtio-vsock, serial, minimal keyboard), KVM-based isolation, plus a companion `jailer` for "a second line of defense". Apache-2.0. — [firecracker-microvm.github.io](https://firecracker-microvm.github.io/)
- **Docker's default seccomp profile** "disables around 44 system calls out of 300+" and is "moderately protective while providing wide application compatibility"; it is an allowlist with `defaultAction: SCMP_ACT_ERRNO`, and "It is not recommended to change the default seccomp profile." Notably it blocks `mount`, `clone` (namespace creation), `bpf`, `io_uring_*`, `open_by_handle_at`, `keyctl`. — [Docker docs: seccomp](https://docs.docker.com/engine/security/seccomp/)
- **nsjail** capabilities (first-party README): namespace set UTS/MOUNT/PID/IPC/NET/USER/CGROUPS/TIME; `chroot()`/`pivot_root()`; read-only bind mounts; custom `/proc` and `tmpfs`; resource limits CPU/memory/fds/process count via rlimits *and* cgroups v1/v2; Kafel seccomp-bpf policies; `--time_limit` default 600 s; `--oom_score_adj`; `--memory_deny_write_execute` (kernel ≥ 6.3); `--use_core_scheduling` (kernel ≥ 5.14). Its own Docker example runs `docker run --privileged … nsjail`. — [nsjail README](https://github.com/google/nsjail)

### 2.5 Does the sandbox support *building* Rust?

A Rust build needs: a writable build/target directory, a writable `$TMPDIR`, `/proc` for some tooling and for `rustc`'s process handling, and the ability to `fork`/`exec` the linker. Concretely:

- Playground: works, because the whole container is the sandbox and the project dir lives in a mounted temp dir outside it (`TMPDIR` "Must be accessible to Docker" — [ui README](https://github.com/rust-lang/rust-playground/blob/main/ui/README.md)). pids limit 512 gives the compiler/linker room; 512 MiB is the observed envelope the project is comfortable with.
- Piston/Judge0 (Isolate): both document compile stages with writable box dirs, so yes, but you must raise limits well above their defaults (Judge0's 128 MB / 5 s CPU cannot build Rust — see §3).
- nsjail: yes, with an explicit writable `tmpfs` for `target/` and a `/proc` mount.
- gVisor: yes — `/proc` and tmpfs are implemented, and CPU work is native; expect extra per-syscall and FS cost during codegen/link.
- Firecracker: yes, unmodified — it's a full Linux guest.

---

## 3. Practical resource-limit numbers for Rust compile-and-run

**Production-reported defaults** (all citations as above):

| System | compile wall | compile CPU | run wall | run CPU | memory | processes | output cap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Rust Playground | 10 s soft request timeout covers compile **and** run | logged if > 60 s | shared with compile | — | **512 MiB** RSS-ish (640 MiB incl. swap) | 512 pids; 10 concurrent compiles/instance | 640 KiB per stream |
| Piston | 10 s | 10 s | 3 s | 3 s | **unlimited by default** | 256 | 1 024 chars |
| Judge0 CE | shares `CPU_TIME_LIMIT`/`WALL_TIME_LIMIT` with run | 5 s (max 15) | 10 s (max 20) | 5 s | 128 MB (max custom 500 MB) | 60 | per-file 1 MB |

**What that means for Rust specifically.** `rustc` is not a small program: it is a large process that spawns LLVM/codegen and then the linker, and the linker's peak RSS can exceed rustc's. Evidence that the ecosystem treats this as non-trivial:

- Judge0's own default of 128 MB. Judge0 is a very widely deployed judge, and 128 MB is chosen for *run-time* of interpreted languages. Compiling even a trivial Rust `bin` crate with a linker inside 128 MB will fail, which is why the `MAX_MEMORY_LIMIT` knob exists (500 MB cap by default) — and even 500 MB is tight once `cc`/`ld` runs.
- The Playground, which does exactly our workload, runs a **512 MiB** cap (640 MiB with swap) and `--oom-score-adj 1000`, i.e. the OOM killer prefers to kill the sandbox rather than the host — a direct statement that ~0.5 GiB is the working envelope for a *single-file* crate with prebuilt dependencies.
- sccache's docs confirm that `bin`, `dylib`, `cdylib` and `proc-macro` crates "invoke the system linker" (see §4), i.e. every learner submission is a link step, not just a codegen step.

**Recommended numbers for a single-file Rust exercise sandbox (these are my engineering recommendations, extrapolated from the above; not measurements):**

| Limit | Recommendation | Rationale |
| --- | --- | --- |
| Compile wall-clock | **30 s** hard, 15 s typical | 3–10× the Playground's 10 s soft timeout, because learners write worse code than playground visitors and a 10 s cut-off produces the worst UX (a correct program reported as "timeout") |
| Compile CPU | **20 s** | guards against `macro_rules!` recursion and pathological generics |
| Run wall-clock | **5 s** hard; 2 s typical | aligns with Piston's 3 s and stays under Judge0's 10 s |
| Run CPU | **2 s** | a learner's loop bug should hit a CPU limit, not a wall-clock limit, so the error message is honest |
| Memory (compile stage) | **2 GiB** | rustc + linker headroom; 512 MiB is fine for hello-world but fails on any crate with a real dependency |
| Memory (run stage) | **512 MiB** | matches the Playground's whole-sandbox budget |
| Pids | **256–512** | Playground uses 512, Piston 256 — enough for rustc's jobserver parallelism; prevents fork bombs |
| Concurrency per host | **≈ 2 × vCPU** concurrent compiles, capped by memory | Playground deliberately runs ~10 concurrent compiles per instance; rustc is CPU-hungry so the real ceiling is cores, and each compile may hold 1–2 GiB |

---

## 4. Cold-start mitigation: what actually helps for Rust

Ranked by impact for *this* workload:

1. **Warm worker containers / a daemon holding the project dir (biggest single win).** The Playground's `worker` is a long-lived process inside a container; the coordinator keeps the container for 60 s of idleness and GCs after 30 s ([`main.rs`](https://github.com/rust-lang/rust-playground/blob/main/ui/src/main.rs), [`websocket.rs`](https://github.com/rust-lang/rust-playground/blob/main/ui/src/server_axum/websocket.rs)). This removes container start (~1 s measured, §2.4) *and* keeps the page cache, the registry cache and the incremental-compilation state warm across a learner's successive "Run" clicks — which is exactly the access pattern of an exercise UI. Any design that starts a fresh container per click pays ~1 s plus cold FS on every click.
2. **Registry + prebuilt dependency artifacts baked into the image.** The Playground's Dockerfile does `cargo fetch` and then actually `cargo build`/`--release`/`clippy` a manifest of the ~top-100 crates and the Cookbook's, so a submission that uses a supported crate does not recompile it ([`Dockerfile`](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/Dockerfile)). For a curriculum that fixes its dependency set, this turns a 30 s build into a ~1 s build. It is a *build-time* cost paid once per toolchain release.
3. **Shared read-only cargo registry mount** (`CARGO_HOME` on a volume, `--offline`): avoids network (which is off anyway) and avoids re-extraction, but gives nothing if step 2 is done properly. Cheap to add; do it as a belt-and-braces measure.
4. **sccache** — real, but with hard caveats that matter here: "Crates that invoke the system linker cannot be cached. This includes `bin`, `dylib`, `cdylib`, and `proc-macro` crates." and "Incrementally compiled crates are not cached by default… sccache exits with an error if `CARGO_INCREMENTAL=1` is set". Also "By default, absolute paths to files must match to get a cache hit. To work around this, use `SCCACHE_BASEDIRS`." — [sccache README](https://github.com/mozilla/sccache#known-caveats). Net effect for a playground: it caches **dependency** rlibs well (if each job's temp dir is normalised with `SCCACHE_BASEDIRS`), but the learner's own `bin` crate — the part that changes on every keystroke — is never cached. So sccache is a *layer-2* optimisation, behind (1) and (2).
5. **Incremental compilation** (`CARGO_INCREMENTAL=1`, the debug-profile default for workspace members) helps only when the *same* project directory is recompiled repeatedly by the *same* toolchain. That is precisely the "learner clicks Run three times in a row" case, so it pairs well with (1) — but it conflicts with (4) (sccache errors out unless `SCCACHE_ALLOW_INCREMENTAL` is set).
6. **Cranelift backend (`rustc_codegen_cranelift`)** — often cited as a compile-speed win. **[uncertain]**: I could not fetch the project README in this session (404 on the branch I tried), so I am not asserting its readiness, speedup, or debuginfo limitations. Treat it as "worth a spike, unverified".
7. **MicroVM snapshot/restore** (Firecracker) is the technique that makes *cold* starts cheap (< 125 ms boot, and faster from a snapshot). It is orthogonal to (1)–(5): snapshots fix container/VM startup, they do not fix "rustc has never seen this crate graph".

**Short version:** for Rust, the biggest cold-start win is *not* a compiler cache. It is (a) never letting the sandbox die between clicks, and (b) having the dependency graph already compiled in the image. Everything else is secondary.

---

## 5. Newer options (2025–2026) and their cost/licence models

- **Firecracker microVM providers.** Firecracker's own site lists integrations/operators: containerd via `firecracker-containerd`, **E2B**, **Fly.io**, **Koyeb**, **Northflank**, Kata Containers, Qovery, webapp.io, `microvm.nix` — [firecracker-microvm.github.io](https://firecracker-microvm.github.io/). Licensing: Firecracker itself is **Apache-2.0**; the providers are commercial.
  - **E2B** pricing (vendor page, fetched 2026-12): Hobby **free + $100 one-time usage credit**, 10 concurrent sandboxes, up to 8 vCPU/8 GiB per sandbox, sessions up to 1 h; **Pro $150/month** + per-second usage, 100 concurrent sandboxes (expandable to 1 100), 32 vCPU/32 GiB on request, SSO add-on $300/month, +500 concurrency for $500/month; **Enterprise** custom with **$2 000/month minimum commit**, 500 concurrent included. — [e2b.dev/pricing](https://e2b.dev/pricing)
- **AWS Lambda MicroVMs** — a *managed* Firecracker primitive (2026): "isolated sandboxes with near-instant launch, state persistence for up to 8 hours, and automatic suspend/resume", "per-second billing, and no compute charges while suspended". Vendor-reported. — [firecracker-microvm.github.io](https://firecracker-microvm.github.io/) and [AWS Lambda MicroVMs docs](https://aws.amazon.com/lambda/lambda-microvms/)
- **Piston public API** — effectively closed to new users since 2026-02-15 (authorisation required, non-commercial educational projects only), so it is no longer a prototyping shortcut; self-hosting (MIT) remains available. — [readme](https://github.com/engineer-man/piston/blob/master/readme.md)
- **Judge0 SaaS** — the project now leads with a managed offering ("Self-hostable or fully managed (SaaS)") alongside GPLv3 CE — [README](https://github.com/judge0/judge0/blob/master/README.md). Pricing **[uncertain]** (I did not fetch the pricing page).
- **Commercial "compiler API" services** (OneCompiler, JDoodle, Paiza and similar): they exist and are cheap, but I could not verify language-version pinning, timeout floors, data handling, or licence terms from first-party pages in this session. **[uncertain]** — and note ADR 0002 already rejects third-party hosting on the grounds that it hands language version, timeout and privacy policy to someone else.
- **Edge isolates** (V8-isolate-based platforms): strong isolation and millisecond starts, but they run JavaScript/Wasm, not `rustc`; irrelevant to this decision.

---

## 6. What this implies

**Viable for a self-hosted Rust sandbox, in order of fit:**

1. **Firecracker microVM per session (or a small warm pool of them), with the toolchain image prebuilt exactly as the Playground does it** (fetched registry + precompiled dependency graph), and the worker daemon inside the VM holding the project directory across clicks. Gives the strongest isolation (< 125 ms boot, hardware-virtualised), a real Linux environment for `rustc`/`ld`/`/proc`, and a natural per-learner blast radius. Cost: you must operate kernel+rootfs images, snapshots and a VM lifecycle — the highest operational bill of any option here.
2. **gVisor (`runsc`) + the same prebuilt image + worker daemon.** Nearly free on startup versus plain Docker (1 144 ms vs 1 193 ms measured, and `runsc do` is cheaper still), meaningfully stronger isolation than shared-kernel containers, and CPU-bound work like rustc runs at native speed. This is the best effort/benefit compromise if a microVM control plane is too much for the first release. Add `--cap-drop=ALL`, no network, read-only rootfs with a writable `target/` tmpfs, `--pids-limit`, and memory/CPU caps — i.e. copy the Playground's flag set and swap the runtime.
3. **nsjail inside a single-tenant VM/host** if you want per-job process-level jails without a container runtime; strongest shared-kernel configuration available (seccomp allowlist + all namespaces + cgroups + rlimits + MDWE). Still not VM-grade.

**Eliminated, and why:**

- **Browser WASM.** No supported `wasm32` *host* for rustc/cargo (`wasm32-*` is Tier 2 *without host tools*), proc macros cannot be loaded without a native ABI, and there is no linker. It cannot produce the borrow-checker diagnostics from the real compiler nor a runnable binary for hidden tests. The only browser-side piece worth having is `rust-analyzer`'s `ra_ap_*` crates for instant, compile-free in-editor feedback — a complement, not a substrate.
- **Piston and Judge0 as the execution substrate.** Both are Isolate-in-Docker with **privileged** containers, i.e. less isolation than option 2 for more operational surface (Judge0 adds Postgres + Redis + Rails). Their defaults are tuned for interpreted languages and are unusable for Rust as shipped (Judge0: 128 MB, 5 s CPU; Piston: 3 s run, 1 024-char stdout). Judge0 is GPLv3. Piston's hosted API is closed. Keep them as *reference designs* — particularly their default numbers and their hardening checklists — not as dependencies.
- **Plain Docker + seccomp/AppArmor as the only barrier.** It is what the Playground does, and 10 concurrent compiles per instance with a 10 s timeout is a fine *prototype* shape — but the Playground is a best-effort public service with a security hall of fame, not a system that accepts hostile input from named users, and its own README admits one actor can fill the shared temp space. For a learning platform with accounts and quotas, layer gVisor or a microVM underneath.

**Non-negotiable invariants regardless of choice** (each traceable to a source above): no network; all capabilities dropped; read-only root except a scratch/target dir with a size quota; pids limit; memory limit *and* an OOM score that favours killing the sandbox; per-stream output caps around 256–640 KiB; separate, generous compile limits from run limits; and a hard rule that the harness never writes learner files through symlink-followable paths (the Judge0 1.13.0 CVEs).

---

## 7. Sources

Primary sources consulted (all fetched directly):

- Rust Playground: [README](https://github.com/rust-lang/rust-playground/blob/main/README.md) · [ui/README](https://github.com/rust-lang/rust-playground/blob/main/ui/README.md) · [compiler Dockerfile](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/Dockerfile) · [coordinator.rs](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/coordinator.rs) · [worker.rs](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/worker.rs) · [limits.rs](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/orchestrator/src/coordinator/limits.rs) · [server_axum.rs](https://github.com/rust-lang/rust-playground/blob/main/ui/src/server_axum.rs) · [websocket.rs](https://github.com/rust-lang/rust-playground/blob/main/ui/src/server_axum/websocket.rs) · [main.rs](https://github.com/rust-lang/rust-playground/blob/main/ui/src/main.rs) · [security_notice.txt](https://github.com/rust-lang/rust-playground/blob/main/compiler/base/security_notice.txt)
- Rust targets: [Platform Support (rustc book)](https://doc.rust-lang.org/nightly/rustc/platform-support.html)
- rust-analyzer as a library: [crates.io `ra_ap_ide`](https://crates.io/crates/ra_ap_ide)
- Piston: [readme.md](https://github.com/engineer-man/piston/blob/master/readme.md) · [repo metadata (MIT, default branch master)](https://api.github.com/repos/engineer-man/piston) · [packages/rust](https://github.com/engineer-man/piston/tree/master/packages)
- Judge0: [README](https://github.com/judge0/judge0/blob/master/README.md) · [judge0.conf](https://github.com/judge0/judge0/blob/master/judge0.conf) · [docker-compose.yml](https://github.com/judge0/judge0/blob/master/docker-compose.yml) · [CVE-2024-28185](https://cveawg.mitre.org/api/cve/CVE-2024-28185) · [CVE-2024-28189](https://cveawg.mitre.org/api/cve/CVE-2024-28189)
- Isolate: [isolate(1) man page](https://www.ucw.cz/moe/isolate.1.html)
- nsjail: [README](https://github.com/google/nsjail)
- gVisor: [performance guide](https://gvisor.dev/docs/architecture_guide/performance/) · [startup.csv](https://gvisor.dev/performance/startup.csv)
- Firecracker: [project site](https://firecracker-microvm.github.io/) · [AWS Lambda MicroVMs](https://aws.amazon.com/lambda/lambda-microvms/)
- Docker: [seccomp profiles](https://docs.docker.com/engine/security/seccomp/)
- sccache: [README](https://github.com/mozilla/sccache)
- Pricing: [E2B](https://e2b.dev/pricing) · [Judge0](https://judge0.com)
