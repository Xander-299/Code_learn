# How open-source teaching platforms define, grade, hint and validate an exercise

Research notes to inform a Rust exercise platform whose Exercise is **a goal + starting code + hidden tests**, run server-side with the real `rustc`/`cargo` in a gVisor sandbox (see [ADR 0002](../adr/0002-real-toolchain-in-server-sandbox.md)).

**Status of the evidence.** Everything below was read from first-party sources: project repositories, their `info.toml` / `config.json` / SQL schema, the runner and CI code, and the maintainers' own docs. Two caveats:

- The web-search backend in this session was unavailable (provider billing error) and the shell was unusable, so sources were located by direct URL against the GitHub API and raw file endpoints. Nothing here rests on a blog post or a third-party summary.
- Claims a repository cannot settle (e.g. whether hint usage correlates with completion — no project publishes that data) are marked **[uncertain]**.
- Quoted excerpts are verbatim from the files named; line-level commentary is mine.

---

## (a) Summary

Five independent projects converge on a surprisingly small design space, and the convergence is the strongest evidence in this document. (1) **An exercise is a directory (or file) plus one entry in a single ordered metadata file** — Rustlings `exercises/<dir>/<name>.rs` + `info.toml`, Exercism `exercises/practice/<slug>/` + `config.json`, Comprehensive Rust `exercise.rs` + a slide, CodeCrafters `stages[]` in `course-definition.yml`. Ordering is never implied by the filesystem; it is the order of entries in that file, and CI asserts the two stay in sync. (2) **Correctness is the language's own test runner**, not a bespoke assertion DSL — `cargo test` (Rustlings, Exercism's Rust track, Comprehensive Rust) or a black-box tester process (CodeCrafters), with results re-serialised into a per-test array so the UI can show *the first failure* and its message. (3) **The reference solution is a separate artifact from the exercise, is never visible while the exercise is open, and is gated on something** — Rustlings literally does not write the solution file to disk until the exercise passes; Exercism ships `.meta/example.rs` and explicitly does not show it to students *or mentors*; Comprehensive Rust puts it on the following slide; Rust by Example has none at all and inverts the polarity (the working code is the lesson, the learner's job is to modify it). Hints, by contrast, are cheap, always on-demand, never auto-shown, and every project that documents them insists they must not be copy-pasteable into the solution. What differs sharply is *scope*: Rustlings has no lessons and no analytics; Exercism has concepts, prerequisites, unlocking and human mentoring and therefore a much heavier contract; Odin has no tests at all and replaces grading with self-marked completion plus peer project submissions; Comprehensive Rust keeps tests in the source file but off the slides. For our product the transferable core is small: one metadata file as the single source of truth for order and hints, hidden `#[test]`s in a file the learner never sees, a CI job that proves every reference solution is green *and* every starter is red, and a reference solution that is materialised only after the hidden tests pass.

---

## (b) Comparison table

| Project | Unit of an exercise | Correctness mechanism | Hint model | Solution handling | Progress model | Content format |
| --- | --- | --- | --- | --- | --- | --- |
| **Rustlings** | one `.rs` file under `exercises/<topic>/`, plus one `[[exercises]]` entry in a repo-wide `info.toml` | `cargo build` → `cargo test` (if `test = true`) → `cargo clippy --profile test` → run the binary; all four must succeed ([`src/exercise.rs`](https://github.com/rust-lang/rustlings/blob/main/src/exercise.rs)) | one prose `hint = """…"""` string per exercise in `info.toml`, a single level, shown only when the learner presses `h`; empty hints are rejected by CI | solution files live in `solutions/` with the same layout, are embedded in the binary, and are **written to disk only after the exercise is completed** | `.rustlings-state.txt`: line 3 = current exercise name, remaining lines = completed names; `check all` re-runs everything and rewrites the file | TOML metadata + plain `.rs` + per-topic `README.md` |
| **Exercism** | a directory `exercises/{practice,concept}/<slug>/` with stub, `tests/`, `.docs/`, `.meta/config.json`, plus one entry in the track's root `config.json` | the track's **test runner** container: language-native test suite, output re-serialised to `results.json` (v1/v2/v3) | optional `.docs/hints.md`, per-task, revealed by a "request a hint" button; must point at resources, not at the answer | `.meta/example.rs` (or `exemplar.rs`) — required, used by CI to prove the tests are passable, deliberately **not** shown to students or mentors | server-side: exercise completion rows drive concept unlocking and Learning Mode | JSON (`config.json` ×2) + Markdown docs + TOML (`tests.toml`) + language files |
| **The Odin Project** | a Markdown lesson file; "projects" are lessons flagged `is_project: true` | **none** — no test harness anywhere; feedback is peer review of a submitted repo URL + live preview | none (curated external resources inside the lesson) | none | `lesson_completions` rows (`user_id`,`lesson_id`, unique) — self-declared | Markdown in one repo; order + metadata in the *site* repo's Ruby DB fixtures |
| **Comprehensive Rust** | one segment = `exercise.md` (statement + skeleton) + `solution.md` + a shared `exercise.rs` with `ANCHOR` markers | `cargo test` over the workspace built from `exercise.rs`; tests live in `exercise.rs` but appear on neither slide | usually none on the slide; instructor answers live; the compiler is the hint | `solution.md` is a **separate following slide**; region markers pull the solution out of the same file | none (slide deck; `minutes:` front-matter for pacing) | mdBook Markdown + `{{#include …:anchor}}` + `editable` code blocks |
| **Rust by Example** | **no exercise unit** — a page of runnable examples; an "Activities" bullet list at the end of the page | none (playground lets the learner run code; nothing is checked) | none | none — the working code *is* the starting point | none | mdBook Markdown, `[output.html.playpen] editable = true` |
| **CodeCrafters** | a *stage* inside `course-definition.yml` (slug, name, difficulty, `marketing_md`, `tester_source_code_url`) | an external black-box tester repo that drives the learner's running program; grading triggered by `git push` | `marketing_md` only; concept slugs link out | the tester source is public and linked per stage (`tester_source_code_url`) | per-stage completion over git; `completion_percentage` marks the "core" stages | YAML course definition + separate tester repos |

---

## (c) Per-project detail

### 1. Rustlings (deepest — closest analogue)

Rustlings v6.5.0 (repo `rust-lang/rustlings`, edition 2024, MSRV 1.88 — [`Cargo.toml`](https://github.com/rust-lang/rustlings/blob/main/Cargo.toml)).

#### 1.1 How an exercise is defined on disk

Repository shape at the root: `info.toml` (39 KB), `exercises/`, `solutions/`, `src/`, `build.rs`, `tests/`, `website/`. The exercise itself is **one Rust file**:

```text
exercises/
  00_intro/ 01_variables/ 02_functions/ … 24_async/ quizzes/
  README.md
```

`exercises/01_variables/variables1.rs` in full:

```rust
fn main() {
    // TODO: Add the missing keyword.
    x = 5;

    println!("x has the value {x}");
}
```

An exercise that is graded by tests carries them **inline**, behind `#[cfg(test)]`, in the same file the learner edits — `exercises/03_if/if1.rs`:

```rust
fn bigger(a: i32, b: i32) -> i32 {
    // TODO: Complete this function to return the bigger number!
    // If both numbers are equal, any of them can be returned.
    // Do not use:
    // - another function call
    // - additional variables
}

fn main() {
    // You can optionally experiment here.
}

// Don't mind this for now :)
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ten_is_bigger_than_eight() {
        assert_eq!(10, bigger(10, 8));
    }
    …
}
```

The metadata entry in `info.toml` (the whole exercise contract, verbatim):

```toml
[[exercises]]
name = "variables1"
dir = "01_variables"
test = false
hint = """
The declaration in the `main` function is missing a keyword that is needed
in Rust to create a new variable binding."""
```

Fields (from [`src/info_file.rs`](https://github.com/rust-lang/rustlings/blob/main/src/info_file.rs)): `name`, `dir` (optional), `test` (default `true`), `strict_clippy` (deny all Clippy warnings), `input_files` (extra data files the exercise reads — e.g. `24_async/async1` ships three `.txt` files), `hint` (required), `skip_check_unsolved`. The file also has a `format_version` so community exercise sets can be versioned independently of the binary.

**Everything is compile-time embedded.** `build.rs` parses `info.toml` and generates a Rust literal containing the info file text, every exercise file, every solution file and every topic `README.md` via `include_str!`/`include_bytes!`:

```rust
let embedded_files = quote! {
    EmbeddedFiles {
        info_file: #info_file,
        exercise_files: &[#(ExerciseFiles {
            exercise: include_bytes!(#exercise_files),
            solution: include_bytes!(#solution_files),
            dir_ind: #dir_inds,
            input_files: #input_files,
        }),*],
        exercise_dirs: &[#(ExerciseDir { name: #dirs, readme: include_bytes!(#readmes) }),*],
    }
};
```

A consequence worth stealing: `rustlings init` writes the `exercises/` tree from the binary and **does not write `solutions/` at all** ([`src/embedded.rs::init_exercises_dir`](https://github.com/rust-lang/rustlings/blob/main/src/embedded.rs) writes exercise files and input files only). The `solutions/` directory is created on demand.

#### 1.2 Learner interaction: watch mode, edit-and-save

`rustlings` with no subcommand starts the watch mode ([`src/watch.rs`](https://github.com/rust-lang/rustlings/blob/main/src/watch.rs)): a `notify` recursive watcher on `exercises/`, plus a terminal key listener. Saving the current exercise file re-runs it immediately (`WatchEvent::FileChange` → `run_current_exercise`). The prompt after each run is literal, from [`src/watch/state.rs`](https://github.com/rust-lang/rustlings/blob/main/src/watch/state.rs): `n:next / h:hint / l:list / x:reset / q:quit ?` (plus `r:run` when started with `--manual-run` because the watcher failed). `l` opens an interactive list showing done/pending status, which is also how a learner jumps back to an earlier exercise.

Subcommands ([`src/cli.rs`](https://github.com/rust-lang/rustlings/blob/main/src/cli.rs)): `init`, `run [name]`, `check-all`, `reset <name>`, `hint [name]`, `dev …`.

#### 1.3 How correctness is checked — exactly the sequence

From `RunnableExercise::run` in `src/exercise.rs`:

```rust
let build_success = cmd_runner.cargo("build", bin_name, output).run("cargo build …")?;
if !build_success { return Ok(false); }

if self.test() {
    let mut test_cmd = cmd_runner.cargo("test", bin_name, output);
    if output_is_some { test_cmd.args(["--", "--color", "always", "--format", "pretty"]); }
    let test_success = test_cmd.run("cargo test …")?;
    if !test_success { run_bin(bin_name, cwd, output, cmd_runner)?; return Ok(false); }
}

let mut clippy_cmd = cmd_runner.cargo("clippy", bin_name, output);
if FORCE_STRICT_CLIPPY || self.strict_clippy() {
    clippy_cmd.args(["--profile", "test", "--", "-D", "warnings"]);
} else {
    clippy_cmd.args(["--profile", "test"]);
}
let clippy_success = clippy_cmd.run("cargo clippy …")?;
let run_success = run_bin(bin_name, cwd, output, cmd_runner)?;
Ok(clippy_success && run_success)
```

So "done" = *builds* **and** *tests pass* **and** *clippy is clean* **and** *the program exits 0 when run*. Note the deliberate extra: when tests fail it also runs the binary, so a program that exits non-zero explains itself rather than leaving the learner confused ("The exercise didn't run successfully (nonzero exit code)"). Also note `--profile test` on clippy, so `#[cfg(test)]` code is linted too.

#### 1.4 Hints: when they are surfaced

One hint per exercise, a plain string in `info.toml`. It is shown when the learner presses `h` — never automatically, never progressively, with no attempt/usage gating: `show_hint` sets `show_hint = true` and re-renders with a `Hint` heading. There is no penalty and no record kept. Some exercises legitimately have no useful hint, and the convention is to say so **explicitly** rather than leave it empty, because CI rejects an empty hint:

```toml
[[exercises]]
name = "quiz1"
hint = "No hints this time ;)"
```

and, from `src/dev/check.rs`:

```rust
if exercise_info.hint.trim_ascii().is_empty() {
    bail!(
        "The exercise `{name}` has an empty hint. Please provide a hint or at least tell the user why a hint isn't needed for this exercise"
    );
}
```

Hints are written in the *voice of a tutor*, not as docs dumps: they name the failing concept, ask a question, and link to a Book section — e.g. `variables5` explains shadowing and links `ch03-01-variables-and-mutability.html#shadowing`. Several hints are deliberately socratic ("What if you do both? What type should `x` be, anyway?"). **No project publishes hint-usage vs. completion data** — the only evidence available is design intent [uncertain].

#### 1.5 Progress tracking

[`src/app_state.rs`](https://github.com/rust-lang/rustlings/blob/main/src/app_state.rs) keeps a file in the learner's directory:

```rust
const STATE_FILE_NAME: &str = ".rustlings-state.txt";
…
const STATE_FILE_HEADER: &[u8] = b"DON'T EDIT THIS FILE!\n\n";
```

Format, per the comment in `write()`: comment line, blank line, **current exercise name**, blank line, then one completed exercise name per line. The interesting part is that the file is not trusted: `check_all_exercises` re-runs *every* exercise in parallel (up to `available_parallelism()` threads), marks each done/pending, rewrites the file, and — if the learner has just "finished" the last exercise — runs the whole set again before showing the finish banner (`done_current_exercise`, comment: "If all exercises are marked as done, run all of them to make sure that they are actually done"). Progress is therefore **re-derivable from the exercise corpus**, not just recorded.

The progress bar is `n_done / exercises.len()` plus `Current exercise: <path>`.

#### 1.6 Solutions: shipped afterwards, by construction

Three facts, all from source:

1. The solution content is embedded in the binary (`build.rs`).
2. The solution file is **only materialised when the current exercise has just been passed** — `src/exercise.rs` `current_solution_path()` calls `EMBEDDED_FILES.write_solution_to_disk(...)`, and its only caller is `src/watch/state.rs`:

```rust
self.done_status = if success {
    if let Some(solution_path) = self.app_state.current_solution_path()? {
        DoneStatus::DoneWithSolution(solution_path)
    } else {
        DoneStatus::DoneWithoutSolution
    }
} else { … DoneStatus::Pending };
```

3. On success the UI prints `Solution for comparison: solutions/<dir>/<name>.rs`.

`solutions/README.md` states the rule to contributors and learners:

> Before you finish an exercise, its solution file will only contain an empty `main` function.
> The content of this file will be automatically replaced by the actual solution once you finish the exercise.
>
> Note that these solutions are often only _one possibility_ to solve an exercise.

**Why this decision, in their own terms.** The repository does not argue the point in prose; it *implements* it, and the surrounding prose supports the same intent: the welcome message in `info.toml` frames the loop as "It's your job to find all errors and fix them!", hints are on request, `CONTRIBUTING.md` tells authors to "Add a solution at `solutions/yourTopic/yourTopicN.rs` **with comments explaining it**", and `solutions/README.md` frames solutions as a *comparison* after the fact. The design conclusion is that a solution is (a) an authoring obligation, (b) a CI fixture, and (c) post-completion reading material — never an in-exercise affordance. My inference, not their sentence: revealing on failure would hand the answer to the learner at the exact moment they are most likely to stop thinking. **No maintainer statement to that effect was found [uncertain]**.

#### 1.7 Ordering

Order = the order of `[[exercises]]` array entries in `info.toml`. Nothing sorts by directory name. `next_pending_exercise_ind()` walks forward from the current index and wraps to the start, so ordering is the curriculum and skipping is handled by "done" bookkeeping rather than by rewriting order. `exercises/README.md` separately maps topic → Rust Book chapter (a human-readable syllabus, not machine-read).

#### 1.8 What CI validates (`cargo dev check --require-solutions`)

Rustlings is the best available model for keeping a corpus honest, because the check is a program, not a linter config. From [`src/dev/check.rs`](https://github.com/rust-lang/rustlings/blob/main/src/dev/check.rs), `check()` runs:

- `format_version` equals the binary's supported version.
- Exercise count ≤ `MAX_N_EXERCISES` (999).
- `Cargo.toml` (or `dev/Cargo.toml`) is byte-identical to what the metadata implies — i.e. **the generated `[[bin]]` list must match `info.toml`**, error message: "The file `Cargo.toml` is outdated. Run `rustlings dev update`…". This is the anti-drift mechanism: adding an exercise without regenerating the manifest fails CI.
- Per exercise, from `check_info_file_exercises`: name non-empty, ≤ 32 chars, only alphanumeric/`_`; `dir` non-empty and legal; **hint non-empty**; name unique; the file exists and contains `fn main()` ("Create at least an empty `main` function to avoid language server errors"); the file contains `// TODO` ("You need to have at least one such comment to guide the user."); `#[test]` presence matches `test = true|false` **in both directions** (tests without `test = true` is an error, and `test = true` without tests is an error).
- `check_unexpected_files("exercises", …)`: only `README.md`, declared exercise files and declared input files may exist, at most one level of nesting. Orphan files fail.
- `check_exercises_unsolved`: runs **every** exercise and fails if any is already solved (opt-out: `skip_check_unsolved = true`, with the hint text explaining why the opt-out exists).
- `check_solutions`: runs **every** solution with `strict_clippy` forced on (`run_solution` → `run::<true>`), fails if a solution is missing (`--require-solutions`), fails if a solution does not pass, then runs `rustfmt --check` on all solutions and `check_unexpected_files("solutions", …)`.

The GitHub workflow [`rust.yml`](https://github.com/rust-lang/rustlings/blob/main/.github/workflows/rust.yml) wires that in as a required job alongside clippy, `cargo fmt --check`, `cargo test` on Ubuntu/Windows/macOS, and a Markdown linter:

```yaml
  dev-check:
    steps:
      - name: rustlings dev check
        run: cargo dev check --require-solutions
```

`CONTRIBUTING.md` also enumerates the authoring obligations ("Name the file `exercises/yourTopic/yourTopicN.rs`. … add a `// TODO: …` comment where user changes are required. Add a solution at `solutions/yourTopic/yourTopicN.rs` with comments explaining it. Add the metadata …").

---

### 2. Exercism

#### 2.1 How an exercise is defined

A practice exercise is a directory; `exercises/practice/anagram/`:

```text
anagram/
  .docs/                 # what the student reads (instructions.md required; introduction/hints optional)
  .meta/config.json      # machine metadata (files, authors, blurb)
  .meta/example.rs       # reference solution — never shown to students
  .meta/tests.toml       # which canonical tests are implemented
  .meta/test_template.tera
  Cargo.toml
  src/lib.rs             # stub the student edits
  tests/anagram.rs       # the test suite, shown to the student
```

`.meta/config.json` (verbatim, contributors list trimmed):

```json
{
  "authors": ["EduardoBautista"],
  "files": {
    "solution": ["src/lib.rs", "Cargo.toml"],
    "test": ["tests/anagram.rs"],
    "example": [".meta/example.rs"]
  },
  "blurb": "Find the words that use the same letters as another word.",
  "source": "Inspired by the Extreme Startup game",
  "source_url": "https://github.com/rchatley/extreme_startup"
}
```

The stub is the skeleton the student edits; the docs recommend it compile rather than merely raise ([practice-exercises docs](https://github.com/exercism/docs/blob/main/building/tracks/practice-exercises/README.md)): "For compiled languages, consider having compilable code, as compiler messages can sometimes be hard to grasp for students new to the language."

The test suite is a normal integration test — one `#[test]` per canonical case, with **all but the first `#[ignore]`d** so the suite is TDD-shaped (`tests/anagram.rs`):

```rust
#[test]
fn no_matches() { … assert_eq!(output, expected); }

#[test]
#[ignore]
fn detects_two_anagrams() { … }
```

and the track's CI runs them with `-- --include-ignored` (see §2.5), so an ignored test is still a test that must pass.

#### 2.2 Concept vs practice exercises, and unlocking

Two arrays in the track root `config.json`: `exercises.concept` and `exercises.practice` (plus `foregone`). Concept exercises carry `concepts` (what they teach) and `prerequisites` (what must be unlocked first); practice exercises carry `practices`, `prerequisites` and `difficulty`. From the Rust track's [`config.json`](https://github.com/exercism/rust/blob/main/config.json):

```json
{ "slug": "magazine-cutout", "name": "Magazine Cutout", "difficulty": 1,
  "concepts": ["entry-api"],
  "prerequisites": ["functions", "option"], "status": "active" }
```

Unlocking is a product rule, documented in [`unlocking-exercises.md`](https://github.com/exercism/docs/blob/main/building/product/unlocking-exercises.md): tracks without concept exercises unlock everything; tracks with them use **Learning Mode**, where completing concept exercises unlocks further exercises. Practice Mode (everything unlocked) is a user setting, and "in either Practice or Learning Mode, one can ask for mentoring on a particular exercise."

A notable data point for us: the Rust track has a `concept` array *and* `"concept_exercises": false` in its status block, so the Rust track ships practice exercises with a recommended order rather than a gated concept syllabus. That is the closest thing to a precedent for "experienced developers learning Rust, no long-form lessons".

#### 2.3 Difficulty and ordering

From [`config-json.md`](https://github.com/exercism/docs/blob/main/building/tracks/config-json.md): ordering is array order ("Exercises are ordered on the website in the same order they are listed in this file"; for practice exercises "The 'Recommended Order' … corresponds with the order of the exercises in the `practice` array"), and difficulty is an integer 1–10 with a fixed UI mapping (1–3 easy, 4–7 medium, 8–10 hard). Both are *declared*, never derived from the filesystem or from CI timing.

#### 2.4 The test-runner contract (the part worth copying)

From [`building/tooling/test-runners/interface.md`](https://github.com/exercism/docs/blob/main/building/tooling/test-runners/interface.md):

- The track's Docker image provides an executable script taking three arguments: exercise slug, an **input directory** (read-only, trailing slash, contains the submitted solution + test files), and an **output directory** (writable).
- "The script must write a `results.json` file to the output directory."
- "The runner must exit with an exit code of 0 if it has run successfully, **regardless of the status of the tests**." (i.e. a failing test suite is a successful run; a crashed runner is not.)
- Budget: "The test runner gets 100% CPU with 3GB of memory for a **20 second window** per solution. After 20 seconds, the process is halted and reports a time-out."

`results.json` (versions 1/2/3) — top level `version`, `status` ∈ {`pass`,`fail`,`error`}, `message` (required when `error`). `status: error` is defined as "No test was executed (this usually means a compile error or a syntax error)" and the message carries the compiler diagnostic, with guidance to keep the message verbatim and rewrite absolute paths. Per test: `name`, `test_code`, `status` ∈ {`pass`,`fail`,`error`}, `message`, `output` (capped at 500 chars, user output only), and optional `task_id` (v3) linking a test to a numbered task in `instructions.md`.

Two rules in that document matter enormously for a web product:

> The tests **MUST** be returned in the order they are specified in the tests file. … The rationale for this is that only the first failure is shown to students and therefore it is important that the correct failure is shown.

and

> This **MUST** be present for Concept Exercises and **SHOULD** be present for Practice Exercises. The difference in this requirement comes from that fact that students are not shown the tests in Concept Exercises…

The Rust track's implementation is deliberately thin ([`rust-test-runner` README](https://github.com/exercism/rust-test-runner/blob/main/README.md)): "The test runner itself is a simple shell script: `run.sh`" whose whole body is `/opt/test-runner/bin/rust_test_runner "$@"`, and "The rust project in this repo is a filter which transforms Cargo's native testing output to the format expected by Exercism". The runner is itself tested by golden tests: "These are golden tests that compare the `results.json` generated by running the current state of the code against the 'known good' `tests/<test-name>/results.json`."

**One sentence:** *the runner is a containerised `run.sh <slug> <in/> <out/>` that must always exit 0 and must emit `results.json` — a per-test array in test-file order, `status` `error` for a compile failure with the real diagnostic in `message`, within a 20 s / 3 GB / 1-CPU budget.*

#### 2.5 CI: what keeps ~100 exercises and ~2 000 tests from rotting

[`.github/workflows/tests.yml`](https://github.com/exercism/rust/blob/main/.github/workflows/tests.yml) runs, on push, PR, manual dispatch **and weekly on a cron** ("0 0 * * 0" — a schedule is how you catch toolchain drift): `configlet lint` (validates both `config.json` files and the docs/file layout), markdownlint, shellcheck, `cargo fmt` diff check, **compilation check on stable *and* beta** with `DENYWARNINGS=1`, a clippy job, tests for the repo's own `rust-tooling`, and a nightly benchmark job marked `continue-on-error`.

The compile/test job goes through [`bin/check_exercises.sh`](https://github.com/exercism/rust/blob/main/bin/check_exercises.sh), which on a PR narrows to the exercises touched:

```sh
files="$(git diff --diff-filter=d --name-only remotes/origin/main |
    grep "exercises/" | cut --delimiter '/' --fields -3 | sort --unique || true)"
```

and [`bin/test_exercise.sh`](https://github.com/exercism/rust/blob/main/bin/test_exercise.sh) does the decisive move — copy the exercise into a temp dir, **overwrite the stub with the example implementation**, then run everything:

```sh
if [ -f "$exercise_path/.meta/example.rs" ]; then
    cp -f "$exercise_path/.meta/example.rs" "$tmp_dir/src/lib.rs"
elif [ -f "$exercise_path/.meta/exemplar.rs" ]; then
    cp -f "$exercise_path/.meta/exemplar.rs" "$tmp_dir/src/lib.rs"
…
cargo $command $cargo_args -- --include-ignored
```

So the invariant CI enforces is: *there exists an implementation under which every test — including every `#[ignore]`d one — passes.* (`configlet sync` + `.meta/tests.toml` additionally track which upstream canonical tests are implemented and why some are intentionally skipped, e.g. `include = false` with `comment = "error handling omitted on purpose"`.)

#### 2.6 Mentoring and the feedback loop

Mentoring is requested per submission (available in both Learning and Practice Mode). Mentor-facing guidance is deliberately kept **outside** the track repo — [`mentoring-notes.md`](https://github.com/exercism/docs/blob/main/building/product/mentoring-notes.md): notes live in the `website-copy` repo under `tracks/<track>/exercises/<exercise>/mentoring.md`, because "Maintaining a track is quite different from writing mentoring notes and requires different skills", and it "Reduce[s] the burden on track maintainers" and allows "quicker iteration". Notes contain "Examples of reasonable solutions", "Common suggestions/pitfalls", "Talking points". The purpose is consistency across mentors, not grading.

#### 2.7 Solution handling (stated rationale)

The reference implementation is required, is used by CI, and is hidden from everyone downstream of authoring — from the practice-exercise docs:

> This implementation is used to verify that there exists an implementation that passed the tests. It is purposefully _not_ the target code that we want a student to aim for. … Mentors will not be shown this code. The example file is _not_ shown to the student when doing in-browser coding and is _not_ downloaded to the student's file system when using the CLI.

The student-facing substitute for "show me the answer" is (a) hints, (b) mentoring, (c) "approaches" documents (`.approaches/<slug>/content.md` + an 8-line `snippet.txt`) which illustrate *how people solve it* without being a copy-paste dump, and (d) the analyzer's nudge to try a different approach.

#### 2.8 How test suites are kept from being trivially gameable

Be clear about the trade-off Exercism chose: for practice exercises **the tests are visible to the student** ("the tests are shown for Practice Exercises", and §2.1's file list puts `tests/<slug>.rs` in the student's editor). So they do not defend against hardcoding with hidden tests; they defend with:

- **upstream canonical data** — exercises are implementations of [`problem-specifications`](https://github.com/exercism/problem-specifications) cases, synced by `configlet sync` and audited by `.meta/tests.toml`;
- **test-case multiplicity and edge cases** — the Rust `anagram` suite covers case-insensitivity, Greek letters, "different characters may have the same bytes", repeated words, and subsets; hardcoding all of that is more work than solving it;
- **hints that may not be copy-pasteable** — "The hints should not spell out the solution, but instead point to a resource describing the solution … not in a way that is directly copy/pasteable into the solution";
- **human mentoring + analyzer tags + approaches** as the quality loop.

Whether any CI check specifically rejects a hardcoded solution: none found [uncertain].

---

### 3. The Odin Project

**On disk.** The curriculum repo is a plain Markdown tree, `/foundations/introduction/how_this_course_will_work.md`, `/javascript/…`, `/react/…` etc. Two templates define the shape of a lesson and a project ([`templates/lesson-template.md`](https://github.com/TheOdinProject/curriculum/main/templates/lesson-template.md)):

```markdown
### Introduction
### Lesson overview
- A LESSON OVERVIEW ITEM.
### Assignment
<div class="lesson-content__panel" markdown="1">
1. A RESOURCE ITEM
   - AN INSTRUCTION ITEM
</div>
```

and the project template replaces the resource list with numbered "REQUIREMENT/USER STORY" items plus an `#### Extra credit` block. Note boxes are HTML `div`s with modifier classes (`.lesson-note--tip`, `.lesson-note--critical`) — the lesson is still one flat Markdown file.

**Ordering is not in that repo.** The site (`TheOdinProject/theodinproject`, Rails) owns the structure: `db/seeds.rb` loads `./db/fixtures/lessons/*.rb`, and each fixture maps a title to metadata ([`foundation_lessons.rb`](https://github.com/TheOdinProject/theodinproject/blob/main/db/fixtures/lessons/foundation_lessons.rb)):

```ruby
'Rock Paper Scissors' => {
  title: 'Rock Paper Scissors',
  description: 'Rock Paper Scissors',
  is_project: true,
  github_path: '/foundations/javascript_basics/project_rock_paper_scissors.md',
  accepts_submission: true,
  previewable: true,
  identifier_uuid: '5cc2b83d-8024-4e07-82a0-38687b75c300',
},
```

Ruby hash insertion order gives the sequence within a section; the DB then carries explicit `position` columns on `paths`, `courses`, `sections` and `lessons` ([`db/schema.rb`](https://github.com/TheOdinProject/theodinproject/blob/main/db/schema.rb)). `identifier_uuid` is the stable identity that survives reordering.

**How "completion" is represented with no test harness.** Two tables, both from `db/schema.rb`:

```ruby
create_table "lesson_completions", id: :serial, force: :cascade do |t|
  t.integer "course_id"
  t.integer "lesson_id"
  t.string  "lesson_identifier_uuid", default: "", null: false
  t.integer "path_id"
  t.integer "user_id"
  t.index ["lesson_id", "user_id"], name: "index_lesson_completions_on_lesson_id_and_user_id", unique: true
end
```

— i.e. completion is a **self-declared row** with a uniqueness constraint (one per user per lesson), denormalised with `course_id`/`path_id` so progress dashboards are cheap.

```ruby
create_table "project_submissions", … do |t|
  t.text    "body"
  t.string  "repo_url"
  t.string  "live_preview_url", default: "", null: false
  t.boolean "is_public", default: true, null: false
  t.integer "likes_count", default: 0, null: false
  …
end
create_table "flags" …      # community moderation of submissions
```

— i.e. the substitute for grading is **submission + public gallery + peer likes/flags**, buffered before going public. `lessons.accepts_submission` and `lessons.previewable` decide which projects get that treatment.

Takeaway for us: Odin proves a large, well-regarded curriculum can run with zero verification — but only because the unit of work is a *project the learner keeps* and the feedback is human. It is the counter-example that clarifies why our correctness loop is the product.

---

### 4. Comprehensive Rust (google/comprehensive-rust)

**Structure.** mdBook slides. Each segment has three files: `exercise.md` (the statement + a skeleton), `solution.md`, and a single `exercise.rs` that is the compile-and-test source of truth with `ANCHOR` region markers. From [`src/control-flow-basics/exercise.rs`](https://github.com/google/comprehensive-rust/blob/main/src/control-flow-basics/exercise.rs):

```rust
// ANCHOR: solution
// ANCHOR: collatz_length
/// Determine the length of the collatz sequence beginning at `n`.
fn collatz_length(mut n: i32) -> u32 {
    // ANCHOR_END: collatz_length
    let mut len = 1;
    while n > 1 { n = if n % 2 == 0 { n / 2 } else { 3 * n + 1 }; len += 1; }
    len
}
// ANCHOR: main
fn main() { println!("Length: {}", collatz_length(11)); } // should be 15
// ANCHOR_END: main
// ANCHOR_END: solution

#[test]
fn test_collatz_length() { assert_eq!(collatz_length(11), 15); }
```

The exercise slide includes only the *outside* of the region and stubs the body with `todo!()` ([`exercise.md`](https://github.com/google/comprehensive-rust/blob/main/src/control-flow-basics/exercise.md)):

````markdown
```rust,editable,should_panic
{{#include exercise.rs:collatz_length}}
  todo!("Implement this")
}

{{#include exercise.rs:main}}
```
````

and the solution slide includes the region that contains the *inside* ([`src/control-flow-basics/solution.md`](https://github.com/google/comprehensive-rust/blob/main/src/control-flow-basics/solution.md)):

**Didactic rationale, in their words** ([CONTRIBUTING.md](https://github.com/google/comprehensive-rust/blob/main/CONTRIBUTING.md)):

> Each segment ends with an exercise. Exercises are typically structured as an `exercise.rs` containing the problem and solution. This is referenced from `exercise.md` and `solution.md`, using `{{#include exercise.rs:anchor_name}}` … The result is that `exercise.rs` is built and tested by `cargo test`.
>
> For segments on day 1, exercises should use `fn main() { .. }` and `dbg!` or `println!`, with students visually verifying the correct output. On subsequent days, prefer tests and omit `fn main() { .. }`. …
>
> Especially for exercises without tests, consider including tests in `exercise.rs` that do not appear in either `exercise.md` or `solution.md`, as these can ensure the solution is correct.

That last sentence is a clean precedent for **hidden tests**: tests that exist in the graded artifact but appear on no student-visible page. And the solution is immediate but *sequenced* — it is the next slide, revealed by the instructor, not an affordance inside the exercise.

**Playpen / runner integration.** Code blocks are `rust,editable` (mdBook playpen → the Rust Playground), and the *exercise* block is additionally `should_panic`, so the skeleton visibly fails when run. There is also a second delivery channel: [`mdbook-exerciser`](https://github.com/google/comprehensive-rust/blob/main/mdbook-exerciser/README.md) is an mdBook *renderer* that materialises the skeleton files for download (`output-directory = "comprehensive-rust-exercises"`), which is how students get a buildable starting tree. Their test story ([CONTRIBUTING](https://github.com/google/comprehensive-rust/blob/main/CONTRIBUTING.md)): `mdbook test` for samples, `cargo test` for the workspace code and samples the Playground can't run ("Some code samples are marked with `ignore` in the Markdown file because the Playground is missing some of the crates we use"), `npm test` for the rendered pages.

---

### 5. Rust by Example (rust-lang/rust-by-example)

The inverse design. There is no exercise directory, no test, no solution. A page is prose plus one or more runnable snippets, and the "exercise" is a bullet list at the end plus inline markers inside the code ([`src/hello/print.md`](https://github.com/rust-lang/rust-by-example/blob/master/src/hello/print.md)):

```rust
    println!("My name is {0}, {1} {0}", "Bond");
    // FIXME ^ Add the missing argument: "James"
…
    // TODO ^ Try uncommenting this line
```

```markdown
### Activities

* Fix the issue in the above code (see FIXME) so that it runs without error.
* Try uncommenting the line that attempts to format the `Structure` struct (see TODO)
* Add a `println!` macro call that prints: `Pi is roughly 3.142` …
```

Integration is mdBook's playpen ([`book.toml`](https://github.com/rust-lang/rust-by-example/blob/master/book.toml)):

```toml
[output.html.playpen]
editable = true
line-numbers = true
```

So: the teaching artifact **is** a working program (the "solution" is shown immediately, because the example is the lesson), the learner's job is to break-and-fix it in a browser editor, and nothing is verified. Its stated purpose is "a collection of runnable examples that illustrate various Rust concepts" — the README notes you must be online to *run* them but can read offline. For our purposes it is the cheapest possible content format (one Markdown page per concept, code block = the exercise) and the weakest possible correctness story. Useful as a fallback format for hint/goal prose, not as a model for grading.

---

### 6. Briefly: other machine-graded, exercise-based platforms

- **CodeCrafters** (challenge definitions are public, e.g. [`build-your-own-redis/course-definition.yml`](https://github.com/codecrafters-io/build-your-own-redis/blob/master/course-definition.yml)): the unit is a *stage* — `slug`, `name`, `difficulty: very_easy|easy|medium|hard`, `marketing_md`, and **`tester_source_code_url` linking to the public Go source of the test that grades that stage**. Grading is black-box (the tester drives the learner's running server) and is triggered by `git push`. Distinct ideas worth stealing: *per-stage test transparency* (the learner can read the exact assertion), *external testers* decoupled from the learner's repo (so tests cannot be edited away), and a `completion_percentage` that marks which stages constitute "done".
- **`exercism/problem-specifications`**: shared canonical test data (`canonical-data.json`) consumed by every track, with `.meta/tests.toml` recording which cases a track implements and which it deliberately skips. Distinct idea: *one test corpus, many languages* — the opposite of our Rust-only start, but the `tests.toml` audit file is worth copying even for one language.

---

## (d) Convergent practices

Direct answers to the six cross-cutting questions first, then the patterns that repeat.

| Question | What practice actually shows |
| --- | --- |
| Smallest viable unit of an exercise | **One source file + one metadata entry.** Rustlings at its minimum is `variables1.rs` (5 lines) + a 4-line `[[exercises]]` block. The smallest *graded* unit is one test file executed by the language's own runner + one metadata entry (Exercism `.meta/config.json` + `tests/<slug>.rs`; Comprehensive Rust a single `exercise.rs`). Nobody's minimum includes a lesson, a video, or a UI page. |
| How correctness is defined | Overwhelmingly **language-native tests**: `cargo test` (Rustlings, Exercism's Rust track, Comprehensive Rust). Rustlings adds clippy + a clean exit as part of "done". Black-box external testers only where the artifact is a service (CodeCrafters). **No project uses golden-output diffing** as its primary mechanism, and **no project invents an assertion DSL** — the one file-format both projects did invent is the *result* schema (`results.json`), not the assertion language. |
| How and when hints are surfaced | On request, one step, no penalty, no gating: Rustlings `h` (and `rustlings hint`), Exercism's "request a hint" button reading `.docs/hints.md`. Never auto-shown; never counted. Both projects forbid the degenerate case (empty hint → CI error; hint that spells out the solution → review rejection). **Evidence that hint usage affects completion: none published by any project [uncertain].** The only testable claim in the sources is intent ("Viewing hints will not be a 'recommended' path"). |
| Solution handling | Four positions, all deliberate: *materialise only after passing* (Rustlings — enforced in code, not convention); *required CI fixture, hidden from students and mentors* (Exercism); *the next slide* (Comprehensive Rust); *none* (Rust by Example, Odin). **No project shows the solution on failure and none unlocks it after N attempts** — the two patterns our brief lists as options are the two nobody chose. |
| CI that keeps the corpus from rotting | A single `check` entry point that (i) runs every solution/reference implementation against the tests and requires green, (ii) runs every starter and requires red, (iii) asserts metadata ↔ disk is a bijection, (iv) asserts generated manifests are up to date, (v) lints/formats. Rustlings: `cargo dev check --require-solutions`. Exercism: `configlet lint` + `bin/check_exercises.sh` (which copies `.meta/example.rs` over the stub and runs `--include-ignored`), on stable *and* beta, plus `rustfmt` and a weekly cron. |
| Order and dependency | Order is **one ordered list in one file** (`info.toml` `[[exercises]]`, `config.json` `exercises.practice[]`, `course-definition.yml` `stages[]`, Odin's DB `position`). Dependency is **named prerequisites**, only where a concept syllabus exists (Exercism `prerequisites` → Learning Mode unlocking). Nobody derives order from the filesystem, timestamps or a graph search. |

The convergent practices, ranked by how many independent projects do them:

1. **One ordered metadata file is the single source of truth for the curriculum** (Rustlings, Exercism, CodeCrafters, Odin-via-fixtures). 4/5. Corollary that all four also practise: a machine check that the list and the files on disk agree.
2. **Correctness is the language's own test runner, and results are re-serialised per test** (Rustlings parses `cargo test` output; Exercism's runner is explicitly "a filter which transforms Cargo's native testing output"; Comprehensive Rust runs `cargo test`; CodeCrafters' testers assert on process behaviour). 4/5. The uniform *reason* given is diagnosability: the learner should see the real toolchain's output, not a reimplementation of it.
3. **The reference solution is a separate artifact, never co-located with the exercise the learner edits** — `solutions/` next to `exercises/`, `.meta/example.rs` next to `tests/`, a following slide, or absent. 4/5 (Rust by Example excepted, by design).
4. **Hints are on-demand, single-level and never sufficient to copy** (Rustlings, Exercism). 2/5 explicitly, but both that do it are the two closest to us.
5. **CI proves the corpus is solvable** — every reference solution is executed against the tests (Rustlings, Exercism). 2/5, and both are the two largest corpora.
6. **Tests that the learner cannot see are an accepted design** (Comprehensive Rust's `exercise.rs`-only tests; Exercism's `test_code` only *required* for concept exercises precisely because practice tests are visible). So hidden tests are a legitimate choice, but note it is the *minority* position: Exercism deliberately shows practice tests to get TDD behaviour.
7. **Deterministic-state progress that can be recomputed** (Rustlings' `check all` re-derives everything; Odin's uniqueness constraint). 2/5, and Rustlings' version is the strongest because the file cannot lie.

Where they disagree, and why it matters to us: **test visibility.** Rustlings shows tests inline in the file the learner edits, Exercism shows the whole test file, CodeCrafters shows the tester source link, Comprehensive Rust hides them. The correlation is with the *goal of the exercise*: where the point is "make this compile and behave", showing tests is a teaching aid; where the point is "solve the problem", hiding them forces generalisation. Our brief fixes hidden tests, so Comprehensive Rust is the precedent to cite and Rustlings/Exercism are the precedent for everything else.

---

## (e) Recommended for us

Tied to the fixed decisions: Rust only, Exercise = goal + starting code + hidden tests, server-side real `rustc`/`cargo` in gVisor, real diagnostics + stdout + per-test pass/fail with assertion diffs, no long-form lessons.

**1. Exercise on disk = one directory, five artifacts, one metadata entry.**
Adopt Rustlings' bijection (`exercises/<topic>/<name>.rs` ↔ one `[[exercises]]` entry) with Exercism's separation of concerns:

```text
exercises/<topic>/<slug>/
  goal.md            # the goal text (replaces instructions.md; Rustlings has none, we need it)
  starter/main.rs    # or starter/src/lib.rs + Cargo.toml — what the learner edits
  tests/<snake_slug>.rs   # hidden; never sent to the browser
  .meta/solution.rs  # reference solution; never sent to the browser
  .meta/config.json  # hints, order key, difficulty, timeout override
```

Rationale: every one of those five files has a proven precedent as *the* unit somewhere (goal → Odin/Exercism `instructions.md`; starter → Exercism stub with "consider having compilable code"; tests → Exercism `tests/`; solution → Exercism `.meta/example.rs`; hints → Rustlings `info.toml`/Exercism `hints.md`). Keep the metadata in **one** ordered file per track rather than a file per exercise, because all four projects that have a curriculum keep its order in one place and validate it in CI.

**2. Correctness: run `cargo test` with the real toolchain and parse per-test results; never invent an assertion DSL.**
Follow the Exercism interface as the *shape of the API*, not as a container contract: our runner already has the sandbox, so we can drop the Docker/`run.sh`/`results.json` indirection — but keep the semantics it encodes, because they are hard-won:

- one always-succeeding *run* whose payload is the per-test array, with an explicit `status: "error"` + verbatim compiler diagnostic when nothing compiled (Exercism's `error` state exists exactly for this);
- **results in test-file order, and the UI shows the first failure first** — Exercism's stated reason ("only the first failure is shown to students") applies to us identically;
- carry the panic message for assertion diffs (`assert_eq!`'s left/right output is already the diff — Rustlings renders `cargo test --format pretty` straight through, which is the cheapest possible "assertion diff" and needs no custom code);
- cap user stdout per test (Exercism: 500 chars) and cap total runtime — Rustlings' practical lesson is that a non-zero exit needs an explicit explanation string, because silence reads as a broken product.

**3. Hints: one prose field per exercise, on demand, never auto-shown, and non-empty by CI rule.**
Copy Rustlings' invariant literally (empty hint is a CI error) and its convention for exercises where a hint would spoil (`hint = "No hints this time ;)"` — non-empty, explicit). Borrow Exercism's three content rules: name the concept, link to the canonical doc (`doc.rust-lang.org/book/...`), and never write anything that can be pasted into the solution. Ship **one** hint level initially — both projects that ship hints ship exactly one, and Rustlings' hints get away with it by being written as questions. Do not build hint analytics until we can A/B it; nothing in the literature we could reach supports a claim about hint usage and completion [uncertain].

**4. Reference solution: hidden while open, unlocked on pass — Rustlings' model, not "reveal on failure".**
This is the recommendation I would defend hardest. Rustlings does not merely hide the solution; it **does not write the file until the exercise is done**, and it prints `Solution for comparison: <path>` only in the `DoneWithSolution` branch. Exercism's complementary move is to keep `.meta/example.rs` out of the student's editor and out of the CLI download, and to declare in its own docs that the example is "purposefully _not_ the target code that we want a student to aim for". Concretely for us: the solution blob is never in the payload of an exercise page; it becomes available in the UI at the moment the hidden tests go green (and, like Rustlings' README, is labelled "one possibility", not "the answer"). If we later want a safety valve for a stuck learner, the precedent to copy is Exercism's *mentoring/hint* channel, not solution-on-failure.

**5. Order and dependency: array order, plus a `requires` list only when we need gating.**
Start with plain array order in one metadata file (Rustlings/Exercism/CodeCrafters all do this). Add a `requires: [<slug>]` field only if we introduce gating; that is Exercism's `prerequisites`, and it is the only project with a real unlocking model *because it is the only one with a concept syllabus*. Do **not** build a concept graph for v1 — the Rust track itself ships `"concept_exercises": false`.

**6. CI: one `check` command, five assertions, run on every PR and weekly.**
Copy Rustlings' `dev check` shape (it is a program that can express invariants a YAML linter cannot) and Exercism's scheduling and matrix:

1. every `.meta/solution.rs` passes the hidden tests (`cargo test -- --include-ignored` — Exercism's `--include-ignored` detail matters if we ever use `#[ignore]`);
2. every `starter/` **fails** the hidden tests (Rustlings' `check_exercises_unsolved`, inverted to be a hard error rather than an opt-out — this is the check that catches "I accidentally shipped the solution in the starter");
3. metadata ↔ disk is a bijection: no orphan exercise dirs, no entries without files, no names duplicated (Rustlings' `check_unexpected_files` + uniqueness);
4. every exercise has a non-empty `goal.md` and a non-empty hint (Rustlings' rule);
5. `cargo fmt --check` + clippy on the corpus, on stable **and** beta, plus a **weekly** run to catch toolchain drift (Exercism's `cron: "0 0 * * 0"`; Rustlings' multi-OS `cargo test`). Beta/nightly is how Exercism notices a diagnostic-wording change before students do; for us, a rustc diagnostic change that breaks a `should_fail_compile` style exercise is the most likely rot vector.

**7. Progress: one small append-only file, and re-derive it server-side.**
Rustlings' `.rustlings-state.txt` (current exercise + completed names, keyed by name not index) is the minimal durable format and survives reordering; the reusable idea is that it is *verifiable* — `check all` re-runs everything and rewrites the truth. On a server the equivalent is cheap: on any doubt, re-run the hidden tests for the claimed completions in the background and repair the record. Do not copy Odin's self-declared completion into anything that gates content.

**8. Explicitly do not build (v1).**
No mentoring marketplace (Exercism's cost is human, and its notes repo exists because of that cost); no concepts/learning-mode machinery; no lesson tree (Odin/Comprehensive Rust need Markdown-first authoring; our goal text + hints is the teaching surface by decision); no custom assertion DSL (nobody with a large corpus built one); no golden-output diffing as the primary grader (reserve it, if ever, for a `main`-driven exercise kind and mark it as a second-class citizen).

---

## Sources

Every URL below was fetched during this research.

**Rustlings** — [README](https://github.com/rust-lang/rustlings/blob/main/README.md) · [Cargo.toml](https://github.com/rust-lang/rustlings/blob/main/Cargo.toml) · [info.toml](https://github.com/rust-lang/rustlings/blob/main/info.toml) · [build.rs](https://github.com/rust-lang/rustlings/blob/main/build.rs) · [src/info_file.rs](https://github.com/rust-lang/rustlings/blob/main/src/info_file.rs) · [src/exercise.rs](https://github.com/rust-lang/rustlings/blob/main/src/exercise.rs) · [src/app_state.rs](https://github.com/rust-lang/rustlings/blob/main/src/app_state.rs) · [src/embedded.rs](https://github.com/rust-lang/rustlings/blob/main/src/embedded.rs) · [src/watch.rs](https://github.com/rust-lang/rustlings/blob/main/src/watch.rs) · [src/watch/state.rs](https://github.com/rust-lang/rustlings/blob/main/src/watch/state.rs) · [src/cli.rs](https://github.com/rust-lang/rustlings/blob/main/src/cli.rs) · [src/dev/check.rs](https://github.com/rust-lang/rustlings/blob/main/src/dev/check.rs) · [CONTRIBUTING.md](https://github.com/rust-lang/rustlings/blob/main/CONTRIBUTING.md) · [solutions/README.md](https://github.com/rust-lang/rustlings/blob/main/solutions/README.md) · [exercises/README.md](https://github.com/rust-lang/rustlings/blob/main/exercises/README.md) · [exercises/01_variables/variables1.rs](https://github.com/rust-lang/rustlings/blob/main/exercises/01_variables/variables1.rs) · [exercises/03_if/if1.rs](https://github.com/rust-lang/rustlings/blob/main/exercises/03_if/if1.rs) · [website/content/usage/index.md](https://github.com/rust-lang/rustlings/blob/main/website/content/usage/index.md) · [.github/workflows/rust.yml](https://github.com/rust-lang/rustlings/blob/main/.github/workflows/rust.yml)

**Exercism** — [test-runner interface](https://github.com/exercism/docs/blob/main/building/tooling/test-runners/interface.md) · [track config.json spec](https://github.com/exercism/docs/blob/main/building/tracks/config-json.md) · [practice-exercises docs](https://github.com/exercism/docs/blob/main/building/tracks/practice-exercises/README.md) · [unlocking exercises](https://github.com/exercism/docs/blob/main/building/product/unlocking-exercises.md) · [mentoring notes](https://github.com/exercism/docs/blob/main/building/product/mentoring-notes.md) · rust track: [config.json](https://github.com/exercism/rust/blob/main/config.json) · [practice/anagram/.meta/config.json](https://github.com/exercism/rust/blob/main/exercises/practice/anagram/.meta/config.json) · [practice/anagram/tests/anagram.rs](https://github.com/exercism/rust/blob/main/exercises/practice/anagram/tests/anagram.rs) · [concept/lucians-luscious-lasagna/.docs/hints.md](https://github.com/exercism/rust/blob/main/exercises/concept/lucians-luscious-lasagna/.docs/hints.md) · [bin/check_exercises.sh](https://github.com/exercism/rust/blob/main/bin/check_exercises.sh) · [bin/test_exercise.sh](https://github.com/exercism/rust/blob/main/bin/test_exercise.sh) · [.github/workflows/tests.yml](https://github.com/exercism/rust/blob/main/.github/workflows/tests.yml) · [rust-test-runner README](https://github.com/exercism/rust-test-runner/blob/main/README.md) · [rust-test-runner bin/run.sh](https://github.com/exercism/rust-test-runner/blob/main/bin/run.sh)

**The Odin Project** — [curriculum README](https://github.com/TheOdinProject/curriculum/blob/main/README.md) · [templates/lesson-template.md](https://github.com/TheOdinProject/curriculum/blob/main/templates/lesson-template.md) · [templates/project-template.md](https://github.com/TheOdinProject/curriculum/blob/main/templates/project-template.md) · [templates/lesson-example.md](https://github.com/TheOdinProject/curriculum/blob/main/templates/lesson-example.md) · site: [db/seeds.rb](https://github.com/TheOdinProject/theodinproject/blob/main/db/seeds.rb) · [db/schema.rb](https://github.com/TheOdinProject/theodinproject/blob/main/db/schema.rb) · [db/fixtures/lessons/foundation_lessons.rb](https://github.com/TheOdinProject/theodinproject/blob/main/db/fixtures/lessons/foundation_lessons.rb)

**Comprehensive Rust** — [CONTRIBUTING.md](https://github.com/google/comprehensive-rust/blob/main/CONTRIBUTING.md) · [src/control-flow-basics/exercise.md](https://github.com/google/comprehensive-rust/blob/main/src/control-flow-basics/exercise.md) · [src/control-flow-basics/solution.md](https://github.com/google/comprehensive-rust/blob/main/src/control-flow-basics/solution.md) · [src/control-flow-basics/exercise.rs](https://github.com/google/comprehensive-rust/blob/main/src/control-flow-basics/exercise.rs) · [mdbook-exerciser/README.md](https://github.com/google/comprehensive-rust/blob/main/mdbook-exerciser/README.md)

**Rust by Example** — [README](https://github.com/rust-lang/rust-by-example/blob/master/README.md) · [book.toml](https://github.com/rust-lang/rust-by-example/blob/master/book.toml) · [src/hello/print.md](https://github.com/rust-lang/rust-by-example/blob/master/src/hello/print.md)

**Others** — [CodeCrafters build-your-own-redis course-definition.yml](https://github.com/codecrafters-io/build-your-own-redis/blob/master/course-definition.yml) · [exercism/problem-specifications](https://github.com/exercism/problem-specifications)
