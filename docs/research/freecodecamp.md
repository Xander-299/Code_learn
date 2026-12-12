# How freeCodeCamp models its curriculum

Research notes for a Rust exercise platform whose Exercise is **a goal + starting code + hidden tests**, executed server-side with the real `rustc`/`cargo` in a gVisor sandbox (see [ADR 0002](../adr/0002-real-toolchain-in-server-sandbox.md), [ADR 0003](../adr/0003-gvisor-runtime-and-warm-workers.md)).

**Status of the evidence.** Web search was unavailable in this session (provider HTTP 402) and the shell was unusable, so every source below was located by direct URL against the GitHub API and raw file endpoints. All quotes are verbatim from the named file at the `main` branch as read on this pass. Two corrections to the brief, which assumed paths that no longer exist:

- There is no top-level `curriculum-schema/`; the schema lives at [`curriculum/schema/`](https://github.com/freeCodeCamp/freeCodeCamp/tree/main/curriculum/schema) (Joi, not TypeScript types).
- There is no `client/utils/`; the test-runner plumbing is [`client/src/templates/Challenges/utils/`](https://github.com/freeCodeCamp/freeCodeCamp/tree/main/client/src/templates/Challenges/utils), and the evaluators themselves now live in a **separate repository**, [`freeCodeCamp/curriculum-helpers`](https://github.com/freeCodeCamp/curriculum-helpers).

Claims that a repository cannot settle are marked **[uncertain]**.

---

## (a) Summary

freeCodeCamp's curriculum is a **directory of Markdown files, one file per challenge, with YAML front matter for metadata and `# --section--` headings for the content blocks** (`--description--`, `--hints--`, `--seed--`, `--solutions--`). Everything else in the repo exists to serve that file: `curriculum/schema/challenge-schema.js` is a Joi schema that validates each parsed file; `curriculum/structure/*.json` holds **ordering as explicit lists** (superblock → chapters → modules → ordered blocks; block → `challengeOrder`); `curriculum/src/` builds the runtime JSON; and a second, much older engine — the client — has to *execute* the challenge. That execution engine is the interesting part and it is entirely browser-side: `tests` is an **array of JavaScript strings**, each `eval`ed inside a hidden sandboxed iframe (DOM challenges) or a Web Worker (JS and Python challenges), with only two injected globals — chai's `assert` and a frozen `__helpers` object. Python is not special-cased in the schema; it is JS test strings that call a `runPython()` bridge into Pyodide (WASM), with the learner's source pre-written to the Pyodide virtual filesystem as `_code` plus a Python AST-helper class `_Node`. Nothing is verified server-side: the completion endpoint accepts `{id, challengeType, files}` and records it (a self-certifying model, with exams and the container-based "freeCodeCamp OS" curricula as the exceptions). The transferable ideas for us are the **file format**, the **per-assertion reporting with human-readable labels**, and the **schema + linter + slug-auditor CI gate**; the parts that must not transfer are the browser-side evaluation (which makes hidden tests impossible), the `eval`-everything test model, and the 34-value challenge-type capability matrix maintained in three parallel maps.

---

## (b) Content model

### b.1 Repository layout

Top level ([repo root listing](https://github.com/freeCodeCamp/freeCodeCamp)):

| Path | What it is |
| --- | --- |
| `curriculum/` | The seed content + its tooling (this is the "content" in the brief's sense) |
| `client/` | Gatsby/React web app — editor, preview, **test runner host** |
| `api/` | Fastify API — progress, certifications, exams, donations |
| `packages/` | Workspace packages: `shared` (config: challenge types, curriculum config), `challenge-builder` (source→runnable build), `challenge-linter`, `oxlint-config` |
| `tools/` | `client-plugins/browser-scripts` (the test-runner bundles), `challenge-editor` and `challenge-helper-scripts` (git submodules) |
| `docker/`, `.devcontainer/`, `e2e/` | Local dev images, Codespaces/devcontainer, Playwright e2e |

Inside `curriculum/` ([listing](https://github.com/freeCodeCamp/freeCodeCamp/tree/main/curriculum)):

```
curriculum/
  challenges/english/blocks/<block>/<id>.md     # one file per challenge
  challenges/english/certifications/            # certification projects
  challenges/.markdownlint.yaml
  dictionaries/                                 # word lists for the English curricula
  i18n-curriculum/                              # git submodule → freeCodeCamp/i18n-curriculum
  licenses/
  schema/            challenge-schema.js, curriculum-schema.js, intro-schema.js,
                     superblock-structure-schema.js, meta-schema.js, scene-assets.js
  src/               build-curriculum.ts, build-superblock.ts, file-handler.ts,
                     filter.ts, lint-localized.ts, challenge-auditor/, test/, generate/
  structure/         curriculum.json, superblocks/<superblock>.json, blocks/<block>.json
```

### b.2 One challenge on disk

Format: **Markdown with YAML front matter**, extension `.md`, **one file per challenge**, filename = the challenge's 24-hex `id`. Path is `curriculum/challenges/<lang>/blocks/<block-dashed-name>/<id>.md`. Real file: [`curriculum/challenges/english/blocks/lab-travel-weather-planner/694acade1d4afdbce71e5840.md`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/challenges/english/blocks/lab-travel-weather-planner/694acade1d4afdbce71e5840.md).

Verbatim, abridged (front matter, description opening, first hint, and the tail sections):

````markdown
---
id: 694acade1d4afdbce71e5840
title: Build a Travel Weather Planner
challengeType: 27
dashedName: build-a-travel-weather-planner
---

# --description--

For this lab, you will use conditional statements to determine whether commuting is possible based on the weather, the distance to travel, and the availability of a vehicle.

**Objective:** Fulfill the user stories below and get all the tests to pass to complete the lab.

**User Stories:**

1. You should create the following variables:
   * `distance_mi` (a number representing the distance to travel in miles)
   ...
1. If the distance is **greater than 6 miles**:
   * You should print `True` if the person has a car **or** has a ride-share app.

# --hints--

You should have a variable named `distance_mi`.

```js
({ test: () => runPython(`assert _Node(_code).has_variable("distance_mi")`) })
```

...

# --seed--

## --seed-contents--

```py

```

# --solutions--

```py
distance_mi = 12
is_raining = False
...
else:
    print(has_car or has_ride_share_app)
```
````

So a challenge file contains, in one artifact: the prose objective, the **tests** (one per `--hints--` entry — the hint *is* the test), the starting code (`--seed-contents--`), and the **reference solution**. Section names are fixed strings consumed by the build (`curriculum/src/build-superblock.ts`); the parser is what turns `# --hints--` entries into the `tests[]` array, pairing each fenced `js` block with the preceding prose as the test's `text`. There are also `## --seed-contents--` sub-sections for multi-file challenges and an `# --notes--` section. Multi-file challenges carry several fenced blocks, each preceded by a `## --filename--` style heading whose extension drives `challengeFiles[].ext`.

### b.3 The schema

Authoritative file: [`curriculum/schema/challenge-schema.js`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/schema/challenge-schema.js) (`Joi.object().keys({...})`). It is a *validator*, so it also encodes conditional rules: `description` is optional only for `step/video/multipleChoice/fillInTheBlank/review` and required otherwise; `url` is required exactly for the CodeAlly/freeCodeCamp-OS types; `quizzes` are forbidden except for `challengeType: 8`; `lang` is required for "language superblocks" and *forbidden* elsewhere; `questions` must be an empty array for non-video/non-quiz types.

The actual field set (every key in the Joi object, grouped by purpose):

| Field | Type / rule | Notes |
| --- | --- | --- |
| `id` | Joi `objectId`, **required** | 24-hex; also the filename |
| `title` | string, **required** | |
| `dashedName` | string `^[a-z0-9-]+$` | URL slug; uniqueness enforced by the auditor, not the schema |
| `challengeType` | number 0–33, **required** | see b.4 |
| `block` | slug, **required** | which block the file belongs to |
| `blockId` | objectId | deprecated MongoDB linkage |
| `blockLabel` | enum `cert-project, workshop, lab, lecture, review, quiz, exam, warm-up, learn, practice` | required for chapter-based superblocks |
| `blockLayout` | enum `challenge-list, challenge-grid, dialogue-grid, link, project-list, legacy-challenge-list, legacy-link, legacy-challenge-grid` | how the block page renders its list |
| `chapter` / `module` | string, required only `when superBlock ∈ chapterBasedSuperBlocks` | the 4-level nesting |
| `superBlock` | string `^[a-z0-9-/]+$` | |
| `certification` | slug-with-slash | present on certification-project challenges |
| `description` | string (conditionally required) | the `# --description--` body |
| `instructions` | string, `min(1)` required for `pythonProject`, `codeAllyCert`, `freeCodeCampOsCert` | |
| `notes` | string, may be empty | `# --notes--` |
| `tests` | array, **required** | two allowed shapes, see (c) |
| `solutions` | `array of array of file` (each ≥1) | `# --solutions--` |
| `challengeFiles` | array of file objects: `fileKey, ext, name, path, seed, contents, editableRegionBoundaries, history, id, error` | the seed editor state |
| `hasEditableBoundaries` | boolean | for "fill in the code region" challenges |
| `usesMultifileEditor` | boolean | |
| `nodules` | array of `{type: paragraph \| interactiveEditor, contents, files[]}` | newer mixed prose/editor body |
| `hooks` | `{beforeAll, beforeEach, afterEach, afterAll}` — all strings | **test lifecycle code, per challenge** |
| `disableLoopProtectTests` | boolean, **required** | per-challenge brake on the infinite-loop guard |
| `disableLoopProtectPreview` | boolean, **required** | |
| `template` | string | HTML shell the build wraps the code in |
| `required` | array of `{link, raw, src, crossDomain}` | external scripts/styles the challenge needs |
| `videoUrl` | string (may be empty) | |
| `videoId`, `videoLocaleIds`, `bilibiliIds` | video-only; `videoId` required for type 11 | `bilibiliIds{aid,bvid,cid}` for CN mirror |
| `transcript` | required for `generic` and `video` | |
| `forumTopicId` | number | discourse link |
| `helpCategory` | **required**, enum `JavaScript, HTML-CSS, Python, Backend Development, C-Sharp, English, Odin, Euler, Rosetta, Chinese Curriculum, Spanish Curriculum, General` | routing for the help sub-forum |
| `isLastChallengeInBlock` | boolean, **required** | drives "next block" navigation |
| `translationPending` | boolean, **required** | i18n bookkeeping inside the content file |
| `lang` | `en-US \| es \| zh-CN`, only for language superblocks | |
| `isExam`, `isHidden`* | boolean | *`isHidden` is not in this schema — see note below |
| `order`, `superOrder`, `suborder`, `challengeOrder` | numbers | legacy/cached ordering; `challengeOrder` is also an object in `structure/blocks/*.json` |
| `prerequisites` | array of `{id, title}`, exam-only | |
| `questions` | array `{text, answers[{answer, feedback, audioId}], solution}` | video / multiple-choice / Odin |
| `quizzes` | array of 10-or-20 question quizzes | type 8 only; each question has exactly 3 `distractors` |
| `fillInTheBlank` | `{sentence, blanks[{answer, feedback}]}` | type 22 |
| `inputType` | `pinyin-tone \| pinyin-to-hanzi` | Chinese A1/A2 only |
| `assignments` | array of strings | type 21 (dialogue) |
| `scene` | `{setup{background, characters[], audio}, commands[]}` | dialogue challenges; validates non-overlapping times |
| `saveSubmissionToDB` | boolean | |
| `demoType` | `onClick \| onLoad` | |
| `msTrophyId` | string, required for type 18 | |
| `sourceLocation` | string | "only to be used for dynamic client updates" |
| `explanation` | string | MCQ/fill-in-the-blank |
| `url` | string | CodeAlly / freeCodeCamp OS |

Note on `isHidden`: it is **not** part of the challenge schema on `main`; it is a *structure* concept (blocks/challenges hidden from listings) handled in `curriculum/structure` and the `filter.ts` step, which is why `isLastChallengeInBlock` and `blockLayout` are the fields that actually appear in a challenge file. If you need hiding per challenge, look at `curriculum/src/filter.ts` rather than the Joi schema. **[uncertain]** on the exact flag name today, as `filter.ts` was not read in full.

`id`, `title`, `challengeType`, `block`, `blockLayout`, `dashedName` (in practice), `helpCategory`, `isLastChallengeInBlock`, `translationPending`, `disableLoopProtectTests`, `disableLoopProtectPreview`, `tests` are the fields a *new* file must carry or CI fails.

### b.4 The `challengeType` enum

From [`packages/shared/src/config/challenge-types.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/packages/shared/src/config/challenge-types.ts):

| # | name | # | name |
| --- | --- | --- | --- |
| 0 | `html` | 17 | `exam` |
| 1 | `js` | 18 | `msTrophy` |
| 2 | `backend` | 19 | `multipleChoice` |
| 3 | `zipline` / `frontEndProject` | 20 | `python` |
| 4 | `backEndProject` | 21 | `dialogue` |
| 5 | `jsProject` | 22 | `fillInTheBlank` |
| 6 | `modern` | 23 | `multifilePythonCertProject` |
| 7 | `step` | 24 | `generic` |
| 8 | `quiz` | 25 | `lab` |
| 9 | `invalid` | 26 | `jsLab` |
| 10 | `pythonProject` | 27 | `pyLab` |
| 11 | `video` | 28 | `dailyChallengeJs` |
| 12 | `codeAllyPractice` | 29 | `dailyChallengePy` |
| 13 | `codeAllyCert` | 30 | `examDownload` |
| 14 | `multifileCertProject` | 31 | `review` |
| 15 | `theOdinProject` | 32 | `freeCodeCampOsPractice` |
| 16 | `colab` | 33 | `freeCodeCampOsCert` |

(3 and 12/13 are aliases: `zipline` === `frontEndProject`, and `codeAllyPractice`/`codeAllyCert` are the legacy VS Code-in-browser types now superseded by `freeCodeCampOs*`.)

**Which values are "write code and get tests run"?**

- **Browser-executed, real test feedback**: `0` html, `1` js, `6` modern, `25` lab, `26` jsLab, `20` python, `27` pyLab, `28`/`29` daily coding challenge, `14`/`23` multifile cert projects, `7` step (workshop steps use the `dom` runner). These map to `submitTypes[...] = 'tests'` and to a build function in `packages/challenge-builder/src/build.ts`.
- **No tests at all** — `hasNoSolution()` returns true for `backend, zipline, backEndProject, step, quiz, invalid, pythonProject, video, codeAlly*, theOdinProject, colab, exam, msTrophy, multipleChoice, dialogue, fillInTheBlank, generic, examDownload, review, freeCodeCampOs*` — these are "submit a URL / answer questions / watched a video" completions.
- **Container-based practice** — `32`/`33` (freeCodeCamp OS), which require `url` and render an external IDE rather than an editor.

Our Rust Exercises are closest to `25`/`26`/`27` (a **lab**: goal text, seed code, hidden-ish tests, no step-by-step narration) — and the `lab`/`workshop`/`lecture`/`review`/`quiz` split is itself evidence of a curriculum correction, see (h).

---

## (c) The test model — the important part

### c.1 Tests are strings of JavaScript, `eval`ed against the learner's code

`tests` is an array of strings. Each string is **JavaScript source**, not an assertion DSL and not a data structure. Two shapes are permitted by the schema:

```js
// public challenges
Joi.object().keys({
  id: Joi.string().allow(''),
  text: Joi.string().required(),
  testString: Joi.string().allow('').required()
}),
// our tests used in certification verification
Joi.object().keys({
  id: Joi.string().required(),
  title: Joi.string().required()
})
```

So for a normal challenge each `tests[i]` is `{ text, testString }` — `text` is the sentence the learner sees ("You should have a variable named `distance_mi`.") and `testString` is the code. The second shape (`{id, title}`, no code) exists for freeCodeCamp-OS challenges, where the verification happens inside the learner's container and the site only needs *labels* for the checks.

The evaluator for JS/HTML/CSS is [`packages/javascript-evaluator/src/javascript-test-evaluator.ts`](https://github.com/freeCodeCamp/curriculum-helpers/blob/main/packages/javascript-evaluator/src/javascript-test-evaluator.ts). Two details matter:

```ts
globalThis.assert = chaiAssert;                         // chai's `assert`
globalThis.__helpers = curriculumHelpers;               // frozen helper library
Object.freeze(globalThis.__helpers);
Object.freeze(globalThis.assert);
```

and the actual execution (note `eval` of the *learner's source followed by the test* in one scope):

```ts
const test = createAsyncIife(rawTest);
let __userCodeWasExecuted = false;
try {
  await eval(`${opts.hooks?.beforeEach ?? ""};
${opts.source};
__userCodeWasExecuted = true;
${test};`);
} catch (err) {
  if (__userCodeWasExecuted) { throw err; }
  console.error(err);
  await eval(test);          // user code threw at top level: retry test alone
}
```

Answers to the brief's questions, precisely:

- **What libraries are available inside a test?** Exactly two injected globals: `assert` (chai) and `__helpers` (the `@freecodecamp/curriculum-helpers` helper library: comment stripping, HTML/CSS parsing helpers, `python.astHelpers`, etc. — [`packages/helpers/lib`](https://github.com/freeCodeCamp/curriculum-helpers/tree/main/packages/helpers/lib)). No `sinon`, no mocha, no `describe`/`it`. Anything else (e.g. a Python `ast` module) must be pulled in by the test itself — the Python tests literally `import ast` inside the JS string.
- **What evaluates them?** `eval`, in a **Web Worker** (JS challenges, `WorkerTestRunner`) or a **hidden sandboxed iframe** (`DOMTestRunner`, `sandbox="allow-scripts allow-forms"`, `srcdoc = <runner script> + <hooks> + <learner html>`). Python challenges use a worker too, with the same JS `eval`, but the assertion bodies are delegated to Pyodide.
- **How does a failure become the message the learner sees?** The evaluator catches the thrown error and returns only `{message, stack, expected, actual}`:

```ts
#createErrorResponse(error: TestError) {
  const hasExpected = hasDefinedProperty(error, "expected");
  const hasActual = hasDefinedProperty(error, "actual");
  return { err: { message: error.message, stack: error.stack,
                  ...(hasExpected && { expected: error.expected }),
                  ...(hasActual && { actual: error.actual }) } };
}
```

`expected`/`actual` are chai's `AssertionError` fields, which is exactly the assertion diff; if they can't be structured-cloned, [`packages/shared/src/messages.ts`](https://github.com/freeCodeCamp/curriculum-helpers/blob/main/packages/shared/src/messages.ts) catches the `postMessage` failure and stringifies them with `format()` before re-posting. The client then renders `err.message` plus the diff; a pass is `{ pass: true }`. Console output is captured alongside every result by `ProxyConsole` (`{ pass/err, consoleOutput }`), which is why learner `print()`/`console.log()` output appears in the same panel as test results.

### c.2 A real test, verbatim

From the travel-weather-planner lab ([file](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/challenges/english/blocks/lab-travel-weather-planner/694acade1d4afdbce71e5840.md)), test 1 and a later behaviour test:

```js
({ test: () => runPython(`assert _Node(_code).has_variable("distance_mi")`) })
```

```js
({ test: () => runPython(`
import ast, io, contextlib

VARIABLES = {"distance_mi", "is_raining", "has_bike", "has_car", "has_ride_share_app"}

def run_case(env, expected):
    tree = ast.parse(_code)
    tree.body = [node for node in tree.body if not (
        isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
        and node.targets[0].id in VARIABLES)]
    clean_code = compile(tree, "<ast>", "exec")
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        exec(clean_code, env)
    assert buffer.getvalue().strip() == expected

run_case({"distance_mi": 0, "is_raining": False, "has_bike": True,
          "has_car": True, "has_ride_share_app": True}, "False")
`) })
```

This is worth studying closely: fCC's Python tests are **not** allowed to just run the learner's program and compare stdout. They rebuild the program with the setup assignments stripped from the AST, inject the test's own variables as globals, capture stdout, and compare — because a learner could otherwise hardcode the printed answer, and because the user stories require specific variables to exist. The `_Node` helper (Python class `ast_helpers.Node`, installed into the Pyodide FS) exists purely to answer structural questions like `has_variable`, `has_call`, `block_has_call`.

### c.3 The code path that runs it

```
Challenge page
 └─ client/src/templates/Challenges/utils/build.ts
      getTestRunner(buildData) → type = runnerTypes[challengeType]     // 'javascript' | 'dom' | 'python'
        → prepTestRunner({sources, build, hooks, loadEnzyme, type})
        → returns (testStrings, timeout) => runTestsInTestFrame(...)
 └─ client/src/templates/Challenges/utils/frame.ts
      loadTestRunner(document)  // <script src="/js/test-runner/<version>/index.js">
      window.FCCTestRunner.createTestRunner({type, code: sources, source, assetPath, hooks})
      window.FCCTestRunner.getRunner(type).runAllTests(tests, timeout)
 └─ tools/client-plugins/browser-scripts/test-runner.ts   // re-export + pins the version in the asset path
 └─ curriculum-helpers packages/main/src/test-runner.ts
      DOMTestRunner    — hidden sandboxed iframe, postMessage protocol
      WorkerTestRunner — Web Worker, 5 s default per-test timeout, terminate + recreate on timeout
 └─ *-evaluator packages (javascript / dom / python) — the `eval`, chai, Pyodide
```

`packages/challenge-builder/src/build.ts` holds the mapping from type to runner verbatim:

```ts
export const runnerTypes: Record<..., 'javascript' | 'dom' | 'python'> = {
  [challengeTypes.js]: 'javascript',
  [challengeTypes.html]: 'dom',
  [challengeTypes.lab]: 'dom',
  [challengeTypes.jsLab]: 'javascript',
  [challengeTypes.pyLab]: 'python',
  [challengeTypes.python]: 'python',
  ...
```

Two operational details we should note:

1. **Tests run one at a time, and each one re-runs the learner's code.** `runAllTests` is `for (const test of tests) await this.runTest(test)`, and in the JS worker the learner's `source` is prepended to *every* test. Ten tests = ten executions of the learner's program. For Rust that is unacceptable (compile is the expensive step); we should compile once and run N test binaries/harnesses against the same artifact.
2. **The DOM runner advertises timeouts it does not honour.** The interface comment says it plainly: *"Note: timeouts are currently ignored in the FrameRunner, since the purpose is to stop evaluation if it is looping indefinitely, but any abort mechanism … would not get called in that case."* Their mitigation is the **loop-protect** instrumentation, switched off per challenge via the required `disableLoopProtectTests` / `disableLoopProtectPreview` flags — a workaround we get for free by executing in a sandbox with a hard wall-clock kill and an exit code.

---

## (d) Execution model, per language family

| Family | Challenge types | Mechanism | Evidence |
| --- | --- | --- | --- |
| **JS / HTML / CSS** | 0, 1, 6, 25, 26, 7 | Everything in the browser. `buildDOMChallenge` transforms files (babel, TS via `typescript-worker.ts`, loop-protect) and concatenates them into an HTML document; the preview lives in iframe `fcc-main-frame` (sandbox `allow-scripts allow-forms`), tests live in a second hidden iframe (`#test-frame`) with the same sandbox. JS-only challenges (`buildJSChallenge`) run tests in a Web Worker. | [`packages/challenge-builder/src/build.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/packages/challenge-builder/src/build.ts), [`client/.../utils/frame.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/client/src/templates/Challenges/utils/frame.ts) |
| **Python** | 20, 27, 23 | **Pyodide (CPython compiled to WASM) inside the same Web Worker as the JS evaluator.** Loaded at runtime from `https://cdn.jsdelivr.net/pyodide/v${pkg.version}/full/` — the code carries a `TODO: host this ourselves`. Learner source is written to the Pyodide VFS as `/user_code.py` and read back into `_code`; each test gets a **fresh globals dict** with `__name__ = "__main__"`; `input()` is replaced by a stub returning `""` so tests don't hit `io` errors. `ast_helpers.py` is written into the FS so tests can ask AST questions via `_Node`. | [`packages/python-evaluator/src/python-test-evaluator.ts`](https://github.com/freeCodeCamp/curriculum-helpers/blob/main/packages/python-evaluator/src/python-test-evaluator.ts), [`tools/client-plugins/browser-scripts/python-worker.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/tools/client-plugins/browser-scripts/python-worker.ts) |
| **"Backend" / APIs (legacy)** | 2, 10, 12, 13 | No execution at all: `buildBackendChallenge` returns `build: ''` and `sources.contents = url`. The learner builds and hosts the app elsewhere; they submit a live URL and a repo URL (`submitTypes[...] = 'project.frontEnd' / 'project.backEnd'`). Originally CodeAlly-hosted VS Code (types 12/13, client dir `templates/Challenges/codeally`). | same `build.ts`; [`challenge-types.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/packages/shared/src/config/challenge-types.ts) `submitTypes` |
| **Relational databases / freeCodeCamp OS** | 32, 33 | A **real VS Code session inside a container you launch yourself**: the site's button opens `https://codespaces.new/freeCodeCamp/back-end-development-and-apis` (GitHub Codespaces), with an alternative "run it locally" flow. The site generates a **user token** which the learner pastes into the container; the in-container harness runs the checks and reports completion back. Challenge files carry `url`; the tests are label-only `{id, title}` objects. | [`client/src/templates/Challenges/freecodecamp-os/codespaces-instructions.tsx`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/client/src/templates/Challenges/freecodecamp-os/codespaces-instructions.tsx), schema `url` rule |
| **Exams** | 17 | A separate environment (`api/src/exam-environment/`), exam-scoped tokens (`exam-environment-token` schema), and `modern-challenge-completed` explicitly refuses exam submissions. | [`api/src/schemas.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/api/src/schemas.ts) exports |
| **Monthly/daily coding challenge** | 28, 29 | Same browser machinery as 1/20; a per-day challenge served from `api/src/daily-coding-challenge/`. | that directory |

The Python migration date is **not** in the repositories I read; Pyodide is the current mechanism (`python-evaluator` imports `pyodide/pyodide.js` and pins the version via `pyodide/package.json`), but I could not verify *when* it replaced the earlier server-side Python runner without web search. **[uncertain]**

For our purposes the key observation is structural: fCC's "execution model" is really *one* model — **the browser** — with three reductions (iframe DOM, worker JS, worker + WASM Python), and two escapes (submit-a-URL, launch-a-container). There is no server-side execution anywhere in the platform.

---

## (e) Structure and ordering

### e.1 The nesting

Four levels today, with a fifth (`chapter`/`module`) added on top of the older three:

```
superBlock   "python-v9"          ← order defined in curriculum/structure/curriculum.json
 └ chapter   "python"             ← curriculum/structure/superblocks/python-v9.json
    └ module "python-basics"      ← same file; may be moduleType: "cert-project" | "review"
       └ block "lab-travel-weather-planner"   ← curriculum/structure/blocks/<block>.json
          └ challenge  "694acade1d4afdbce71e5840.md"
```

- `superBlock` also exists as a **certification** (a superblock with `certification: <slug>` challenges at the end).
- `block` is the unit of "one page listing several challenges" and the unit of `blockLayout`; `blockLabel` classifies it pedagogically (`lecture`, `workshop`, `lab`, `review`, `quiz`, `exam`, `warm-up`, …).
- Only `chapter`-based superblocks must declare `chapter` + `module` + `blockLabel` in the challenge file (schema `Joi.when('superBlock', {is: chapterBasedSuperBlocks, …})`), which is why legacy superblocks look flat and v9 superblocks look deep.

### e.2 Ordering is explicit JSON, never filenames

Three files, in order of precedence:

1. [`curriculum/structure/curriculum.json`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/structure/curriculum.json) — `{"superblocks": [...] , "certifications": [...]}`, i.e. the top-level order. It has roughly a hundred entries, many of which are the same curriculum twice (`python` + `python-v9`, `javascript-algorithms-and-data-structures` + `-22` + `-v9`) or legacy certification slugs.
2. `curriculum/structure/superblocks/<superblock>.json` — chapters → modules → an **ordered array of block slugs**. Example from `python-v9.json`:

```json
{ "dashedName": "python-basics",
  "blocks": ["lecture-introduction-to-python", "lecture-understanding-variables-and-data-types",
             "workshop-report-card-printer", "lecture-introduction-to-python-strings",
             "workshop-employee-profile-generator", "workshop-employee-profile-validator",
             "workshop-bill-splitter", "lecture-booleans-and-conditionals",
             "workshop-movie-ticket-booking-calculator", "lab-travel-weather-planner",
             … "review-python-basics", "quiz-python-basics"] }
```

Note the teaching rhythm encoded right there: lecture → workshop → lab → (more lectures/workshops) → review → quiz. `python-v9` has **91** blocks in 18 modules.

3. `curriculum/structure/blocks/<block>.json` — the *challenge* order inside a block, by id and title:

```json
{
  "isUpcomingChange": false,
  "dashedName": "lab-travel-weather-planner",
  "helpCategory": "Python",
  "blockLayout": "link",
  "challengeOrder": [{ "id": "694acade1d4afdbce71e5840", "title": "Build a Travel Weather Planner" }],
  "blockLabel": "lab",
  "usesMultifileEditor": true
}
```

Tooling exists to edit these lists safely rather than by hand: `pnpm update-challenge-order`, `insert-challenge`, `insert-step`, `reorder-tasks`, `delete-step`, `create-next-challenge` ([`curriculum/package.json`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/package.json), scripts delegating to the `tools/challenge-helper-scripts` submodule). The numeric `order` / `superOrder` / `suborder` / `challengeOrder` fields still exist in the schema as cached values, but the JSON lists are the source of truth.

### e.3 How many challenges

Rough, from the structure I read: **about a hundred superblock entries** (many of them v9/legacy duplicates of the same curriculum), `python-v9` alone has **91 blocks in 18 modules**, and blocks hold between 1 (labs) and ~20 (workshops/lectures) challenges — so the total is in the thousands of challenge files per language, before the 11–12 locale copies in the i18n submodule. I did not count the `english/blocks` directory (too large to enumerate through the API in this session). Treat "several thousand" as **[uncertain]**; the order of magnitude is not.

### e.4 Can a learner skip around?

Mostly yes, and this is a design choice visible in the schema rather than in prose:

- Every challenge is a URL: `/learn/<superBlock>/<block>/<dashedName>` — the **slug auditor** builds exactly this string and only enforces uniqueness (`curriculum/src/challenge-auditor/index.ts`), not sequencing.
- The only hard gate in the schema is `prerequisites` and it is **exam-only** (`Joi.when('challengeType', {is: [challengeTypes.exam]})`).
- `isLastChallengeInBlock` drives the "next block" affordance, not permission.
- What *is* enforced is display order and grouping (`blockLayout: 'link'` for single-challenge labs, `'challenge-list'`/`'challenge-grid'` for multi-challenge blocks).

So fCC is "ordered, not locked": the curriculum has a strong intended sequence, learners can deep-link anywhere. The finer question — whether *steps inside a workshop* are individually navigable in the current UI — I could not verify from these files. **[uncertain]**

---

## (f) Progress, completion and anti-cheat

**Completion is recorded server-side, but it is self-certifying.** The browser tells the API "I completed challenge X" and the API believes it. The endpoint contract is the proof, from [`api/src/schemas/challenge/modern-challenge-completed.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/api/src/schemas/challenge/modern-challenge-completed.ts):

```ts
export const modernChallengeCompleted = {
  body: Type.Object({
    id: Type.String({ format: 'objectid', maxLength: 24, minLength: 24 }),
    challengeType: Type.Number(),
    files: Type.Optional(Type.Array(Type.Object({
      contents: Type.String(), key: Type.String(), ext: Type.String(),
      name: Type.String(), history: Type.Array(Type.String())
    })))
  }),
  response: { 200: Type.Object({ completedDate: Type.Number(), points: Type.Number(),
                                 alreadyCompleted: Type.Boolean(),
                                 savedChallenges: Type.Array(savedChallenge) }), … }
```

There is **no field for test results**. Passing the tests is a client-side fact; the server records the completion, the timestamp, the points and (optionally) the learner's files. Consequences:

- **Progress lives in the user document in MongoDB**, written through a handful of endpoints: `modern-challenge-completed`, `backend-challenge-completed`, `project-completed`, `save-challenge` (partial work, hence `savedChallenges` and the `files[].history` undo stack), `submit-quiz-attempt`, `ms-trophy-challenge-completed`, `exam-challenge-completed`, `daily-coding-challenge-completed`, `reset-my-progress`, `reset-module`. All exported from [`api/src/schemas.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/api/src/schemas.ts). Field-level detail of the Mongo `completedChallenges` document was not read here. **[uncertain]** on exact field names; the endpoint surface is certain.
- **Anti-cheat is policy, not mechanism.** `PUT /settings/update-my-honesty` takes a body that must literally be `{ isHonest: true }` ([`update-my-honesty.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/api/src/schemas/settings/update-my-honesty.ts)) — an academic-honesty pledge accepted before certification work. Exams are the one place with real enforcement: a separate environment, exam tokens, and the completion endpoint rejecting exam submissions.
- **Certification claims**: certification projects are ordinary challenges with `certification` set; the legacy project types submit `{solution, githubLink}` via `projectCompleted` — i.e. a URL is stored, and the "verification" is a human/automated check later, not a test run. The certificate itself is a separate record (`api/src/schemas/certificate/{cert-slug, certificate-verify}.ts`).
- **For us this is the single most important divergence**: our hidden tests only mean something if the verdict is produced where the learner can't reach it. fCC can't do that because it has no server execution — the tests must run in the browser to run at all.

---

## (g) Authoring and CI

**Authoring workflow.** The content lives in git; the intended loop is "edit a `.md`, run the build + tests, open a PR". fCC provides generators so humans rarely hand-write ordering files: `create-next-challenge`, `create-this-challenge`, `create-empty-steps`, `insert-challenge`, `delete-challenge`, `insert-step`, `reorder-tasks`, `update-step-titles`, `update-challenge-order` — all in [`curriculum/package.json`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/package.json) delegating to the `tools/challenge-helper-scripts` submodule. There is also a browser-based **challenge editor** (submodule [`tools/challenge-editor`](https://github.com/freeCodeCamp/challenge-editor)) for editing a challenge in place.

**Automated validation — yes, in several layers:**

| Layer | What it enforces | Where |
| --- | --- | --- |
| **Joi schema** | required fields, enums, conditional requirements (`url` only for OS types, `lang` forbidden outside language superblocks, `quizzes` only for type 8, `challengeType` ≤ 33), quiz length exactly 10 or 20, dialogue non-overlap | [`curriculum/schema/challenge-schema.js`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/schema/challenge-schema.js) |
| **Markdown lint** | every fenced code block closed; every YAML fenced block parses; prism language tags valid | [`packages/challenge-linter/src/linter/`](https://github.com/freeCodeCamp/freeCodeCamp/tree/main/packages/challenge-linter/src/linter) — e.g. `closed-code-blocks`: *"Code blocks must have closing triple backticks"* |
| **Slug auditor** | no duplicate `/learn/<super>/<block>/<slug>` url per language across audited superblocks; **exits 1** on failure | [`curriculum/src/challenge-auditor/index.ts`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/src/challenge-auditor/index.ts) |
| **Content tests (vitest)** | the block/challenge builder output: `test-gen` generates a test per block, then `vitest run` | `pnpm test`, `curriculum/src/build-superblock.test.js`, `curriculum/src/test/generate-block-tests.ts` |
| **Seed semicolons** | a codemod's own check mode: `check-seed-semicolons` fails if seeds drift | `curriculum/src/fix-seed-semicolons.ts` |
| **i18n workflows** | `i18n-validate-prs.yml`, `i18n-validate-builds.yml`, `crowdin-upload.curriculum.yml`, `curriculum-i18n-submodule.yml` | [`.github/workflows/`](https://github.com/freeCodeCamp/freeCodeCamp/tree/main/.github/workflows) |

`pnpm lint` in the curriculum workspace is `oxlint --deny-warnings && pnpm lint-challenges` (= `tsx src/lint-localized`), so **the challenge linter is a lint step**, not a separate optional gate. The exact CI job wiring (which workflow invokes `pnpm test` for the curriculum) was not read; [`node.js-tests.yml`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/.github/workflows/node.js-tests.yml) is the likely host. **[uncertain]** on the precise job, certain that no challenge file can merge while failing the schema, the markdown rules, the slug audit or the generated block tests, since those are all reachable from the workspace's own `lint`/`test` scripts.

**What the docs say.** The contributor documentation is a separate Astro site, [`freeCodeCamp/contribute`](https://github.com/freeCodeCamp/contribute) → <https://contribute.freecodecamp.org>. I read its `AGENT.md`, which is about maintaining the docs site itself (Nimbus/Astro mechanics), not about challenge authoring; the curriculum style guide pages were not locatable by direct URL in this session. **[uncertain]** on their prose conventions — so the conventions above are inferred from *enforcement code*, which is the more reliable source anyway.

**Common review objections, as encoded in the rules** (this is the honest way to read a project's review culture, since reviewers mostly enforce what CI already checks): unclosed code fences, invalid YAML in a fenced block, duplicate URL slugs, wrong `helpCategory`, missing `isLastChallengeInBlock`/`translationPending`/`disableLoopProtect*`, a quiz with 9 or 21 questions, dialogue timings that overlap, and a seed whose semicolons don't match house style (there is a codemod precisely because reviewers kept asking for it).

---

## (h) Stated and observable lessons

### h.1 What the repo itself records as corrections

These are inferences from the schema and structure files — the "corrections" are visible as scar tissue, which is stronger evidence than a blog post would be:

1. **Long challenges were broken up.** `blockLabel` now distinguishes `lecture`, `workshop`, `lab`, `review`, `quiz`, `exam`, `warm-up`; the `python-v9` module rhythm is lecture → workshop → lab → review → quiz. A single 40-step "challenge" became a block of small units with a review and a quiz at the end. The `step` challenge type (7) exists only to number the steps inside a workshop.
2. **Prose that gives away the answer was replaced by tests that state the property instead.** The hint text is the *user story* ("You should use at least one boolean operator…"), and the assertion underneath checks structure (`ast.BoolOp` / `ast.UnaryOp(Not)`), not an exact string. The tests are written against *behaviour + shape*, which is the only way a "print True/False" exercise can't be gamed by hardcoding.
3. **Challenge identity churn is expensive.** `curriculum.json` carries `python` *and* `python-v9`, three JavaScript superblocks (`-22`, `-v9`, plain), and `legacy-*` certification slugs. Migration is done by adding a parallel superblock and leaving the old one addressable, because challenge `id`s are the primary keys in learners' progress records. The lesson for us: pick stable ids and a `schemaVersion` on the challenge file from day one.
4. **Execution quirks leaked into the content format.** `disableLoopProtectTests` and `disableLoopProtectPreview` are **required fields on every challenge** — a per-challenge escape hatch from a browser-execution limit, which is precisely the kind of thing a server-side runner makes unnecessary.
5. **i18n bookkeeping lives in the content file.** `translationPending` is required on every challenge; translations are full copies of the file in another directory. Every structural edit to an English challenge invalidates 12 translated copies, so they built a sync workflow (below).
6. **The capability matrix is duplicated.** Adding one challenge type requires touching `challenge-types.ts` (4 maps: names, `hasNoSolution`, `viewTypes`, `submitTypes`), `challenge-builder/src/build.ts` (`buildFunctions` + `runnerTypes`), plus a view component and a `blockLabel`. Types 12/13 (CodeAlly) and 3 (`zipline` alias) are still there as legacy. This is the clearest "mistake we can avoid" in the whole repository.

### h.2 Translations (i18n) — the file layout

- English is the source of truth: `curriculum/challenges/english/blocks/<block>/<id>.md`.
- Translations are a **separate repository**, [`freeCodeCamp/i18n-curriculum`](https://github.com/freeCodeCamp/i18n-curriculum), mounted as a git submodule at `curriculum/i18n-curriculum` ([`.gitmodules`](https://github.com/freeCodeCamp/freeCodeCamp/blob/main/.gitmodules)).
- Inside it, the layout mirrors English one directory per locale: `curriculum/challenges/{arabic, chinese, chinese-traditional, espanol, german, italian, japanese, korean, portuguese, swahili, ukrainian}/…` — **full copies** of every challenge file, same `<id>.md` filenames.
- Sync is automated, per that repo's [README](https://github.com/freeCodeCamp/i18n-curriculum/blob/main/README.md): the *"Sync curriculum with freeCodeCamp main"* workflow *"copies English challenge changes from freeCodeCamp `main` into every locale. It then opens and merges a pull request in this repository, and runs the Update i18n-curriculum submodule workflow."* It works from a checkpoint commit recorded in the last camperbot sync commit message. A second workflow opens a PR in the main repo bumping the submodule.
- The API schema allows `lang: 'en-US' | 'es' | 'zh-CN'` only for "language superblocks" (the English/Spanish/Chinese *teaching* curricula) — i.e. there is a distinction between *locale of the UI+content* and *subject language being taught*.

Observable cost: 12 full copies of a multi-thousand-file curriculum, plus a required `translationPending` flag, plus two workflows, plus a git submodule. That is the price of "translate the files". For a Rust-only platform launching English-first, the cheap alternative is to keep `goal`, `hint.text` and `title` as separate translatable strings (or a sidecar `<id>.<lang>.md` with only those sections), never duplicating code or tests.

---

## (i) What we should copy

1. **One file per exercise, with the whole exercise in it.** YAML front matter for metadata + fixed section markers (`--description--`, `--hints--`, `--seed--`/`--seed-contents--`, `--solutions--`). Benefits that show up in fCC's own workflow: git diffs are per-exercise; a challenge is reviewable as one diff; the reference solution sits next to the tests, so "do the tests accept a correct solution?" is answerable by running the file; nothing about the content requires a CMS.
2. **Tests as an ordered array of independently reported, human-labelled checks.** fCC's `tests[i] = {text, testString}` gives three things at once: a per-test pass/fail list in the UI, a stable label ("You should…") that doubles as the hint, and a natural place for `expected`/`actual` on failure. For Rust: `{ name, code }` where `code` is a hidden integration test, and the runner reports `name → pass/fail/err` with `left/right` diffs from a `pretty_assertions`-style output.
3. **Schema-as-code with conditional rules + a slug auditor in CI.** The Joi schema proves that a single declarative validator can carry most review comments (required fields, enums, "url only for type X", "quiz needs 10 or 20 questions"), and the auditor shows the right way to protect URL identity (per-language uniqueness, exit code 1). We should copy the *shape*: one schema module, one `conformance` test that parses every exercise file, one uniqueness check over `(track, module, exercise-slug)`.
4. **A `lab`-shaped unit: goal + seed + tests, no narration.** fCC's newer `blockLabel: 'lab'` challenges (like the travel-weather-planner) are exactly our product — objective stated as user stories, empty or minimal seed, hidden-ish tests under each story. Their existence in a curriculum that started as step-by-step instruction is evidence the model works for "no long-form lessons".
5. **Explicit ordering files, not filenames.** `superblocks/<sb>.json` (ordered block list) + `blocks/<block>.json` (ordered `challengeOrder`) is a cheap, reviewable, reorderable source of truth, and it decouples display order from directory names — which matters the day you reorder or insert an exercise.
6. **Reference solutions in the content + a rule that every challenge has one** (`hasNoSolution()` is the explicit allowlist of exceptions). That is the cheapest possible regression test for "the tests accept a correct solution".

## (j) What does not transfer, and why

1. **Browser-side execution of tests.** fCC has no choice: no server runs learner code, so tests must be JS strings `eval`ed in the page — which means (a) the "hidden" tests are shipped to the learner and readable in devtools, (b) the verdict is the client's word (see the `modern-challenge-completed` body: no results field), and (c) tests can be defeated by monkey-patching `assert`. Our entire premise — hidden tests whose verdict we can trust — is incompatible with that. We run the tests server-side against the same artifact we compile.
2. **`eval` as the test format.** It buys maximum expressive power (a test can be arbitrary JS, including `runPython` into Pyodide) at the cost of: no static checking of tests, no isolation between test and learner code (they share one scope in the JS worker — the learner's `const` can collide with a test's), and no way to *reason* about a test without running it. For Rust we want tests to be real `#[test]` code in the crate, compiled and run by `cargo`, so the compiler checks the test itself.
3. **A 34-value challenge-type enum with a capability matrix in four maps.** `challengeType` drives `viewTypes`, `submitTypes`, `buildFunctions`, `runnerTypes`, `hasNoSolution` and the schema's conditionals; the aliases (`zipline`, `codeAlly*`) are permanent legacy. A Rust-only launch needs exactly one path; keep the enum *internal* and don't let it become a public taxonomy of content kinds. If we add languages later, add a `language` field, not 30 more type numbers.
4. **Re-running the learner's code once per test.** Ten tests = ten executions in fCC (`source` prepended to each test). For `cargo` that would be absurd. Compile once, run the harness once, parse per-test results.
5. **Full-directory translation copies + a submodule + two sync workflows.** Correct for their scale, but the `translationPending` flag and the 12-copy fan-out are pure maintenance debt at our size; keep translatable strings separate from code/tests from the start.
6. **Self-certified completion.** We should not accept "the browser says it passed". Their model survives because the *product* is the curriculum; ours survives only if the verdict is credible, so progress must be recorded from the runner's own output (with the compile/run transcript stored as evidence).

### One thing worth copying that is easy to miss

**The `hooks` block** (`beforeAll`/`beforeEach`/`afterEach`/`afterAll`, all JS strings, per challenge, in the schema). It is how a challenge sets up shared fixtures or fakes something the environment lacks — cheap, explicit, and scoped to the challenge rather than to the platform. Our analogue is a per-exercise `setup`/`teardown` in the Rust harness (e.g. a pre-populated data directory, a fixed `TZ`, a seeded RNG), declared in the exercise file rather than baked into the sandbox image.

---

## Appendix: files worth reading if you continue this

| Purpose | URL |
| --- | --- |
| Challenge schema (Joi) | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/schema/challenge-schema.js |
| Challenge-type enum + 4 capability maps | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/packages/shared/src/config/challenge-types.ts |
| Markdown+front-matter → JSON build | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/src/build-superblock.ts |
| Structure: top-level order | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/structure/curriculum.json |
| Structure: one superblock (chapter→module→block) | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/structure/superblocks/python-v9.json |
| Structure: one block (challengeOrder) | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/structure/blocks/lab-travel-weather-planner.json |
| Real lab challenge (full test file) | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/challenges/english/blocks/lab-travel-weather-planner/694acade1d4afdbce71e5840.md |
| Source→runnable build + runner type map | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/packages/challenge-builder/src/build.ts |
| Client-side test-runner host | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/client/src/templates/Challenges/utils/frame.ts |
| Runner classes (iframe + worker) | https://github.com/freeCodeCamp/curriculum-helpers/blob/main/packages/main/src/test-runner.ts |
| JS test evaluator (`eval`, chai, `__helpers`) | https://github.com/freeCodeCamp/curriculum-helpers/blob/main/packages/javascript-evaluator/src/javascript-test-evaluator.ts |
| Python test evaluator (Pyodide, `_code`, `_Node`) | https://github.com/freeCodeCamp/curriculum-helpers/blob/main/packages/python-evaluator/src/python-test-evaluator.ts |
| Completion endpoint contract | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/api/src/schemas/challenge/modern-challenge-completed.ts |
| Honesty pledge endpoint | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/api/src/schemas/settings/update-my-honesty.ts |
| Slug auditor | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/curriculum/src/challenge-auditor/index.ts |
| Markdown linter rules | https://github.com/freeCodeCamp/freeCodeCamp/tree/main/packages/challenge-linter/src/linter |
| freeCodeCamp OS launch flow (Codespaces) | https://github.com/freeCodeCamp/freeCodeCamp/blob/main/client/src/templates/Challenges/freecodecamp-os/codespaces-instructions.tsx |
| Translation repo + sync workflow | https://github.com/freeCodeCamp/i18n-curriculum |
