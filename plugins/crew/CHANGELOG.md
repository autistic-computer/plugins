# Changelog

## 0.4.1

- `speed` takes `default` for codex: the job runs on the CLI's own service tier
  even when `CREW_CODEX_SPEED` set a faster one. The environment is read once
  when the server starts, so this is the only way back to the default tier
  without restarting crew.

## 0.4.0

- `wait` takes `any: true` and returns as soon as the first listed job that is
  still running settles. The others keep running and keep pushing their
  findings; only the reported job's completion is held back.
- `amend` changes the task of a job that has not finished. A queued job's brief
  gets the change; a running job is stopped and its provider session resumed
  with it, keeping what it read and did, under the same job_id. A job with no
  session yet starts over with the amended brief.
- `spawn` takes `worktree: true`: the job runs in a git worktree cut from the
  tree as it is, uncommitted and untracked files included. `apply` brings its
  changes back as one all-or-nothing patch on the working tree, `discard`
  drops them. `CREW_WORKTREE_DIR` says where worktrees go.
- Every write job reports the files it changed: `result` lists them as git
  name-status lines, the job view counts them, and the completion line says how
  many. crew snapshots the tree through a scratch index, so the real index is
  never touched.
- `.crew/brief.md` files in `cwd` and its parents are appended to every brief,
  outermost first. `spawn` returns the paths it used; `house_rules: false`
  skips them.
- `spawn` takes `read_dirs` for agy: directories a read-only worker may read
  outside `cwd`, passed as `--add-dir`.
- `limits` reports per provider the jobs and tokens this session used (a
  resumed codex session counted once) and, for codex, the account's rate-limit
  windows from codex's own session log.
- Pushes can go over a Claude Code channel: crew declares `claude/channel`, and
  with `CREW_PUSH` unset it uses it when the session was started with crew as
  a channel, so a push arrives as `<channel source="crew">` instead of as a
  message from "another Claude session". `CREW_PUSH` is now `auto`, `socket`,
  `channel` or `off`. On the socket, each push now names Claude Code's wrapper
  and contradicts it.

## 0.3.0

- `limits` reads the worker limit and, with `max_running`, changes it while the
  session runs. Raising it starts queued jobs at once; lowering it leaves
  running workers alone. `CREW_MAX_JOBS` is now only the starting value, and
  the limit is at most 64.
- `limits` and `providers` report the machine: logical CPUs, one-minute load,
  total and free memory. `status` and `providers` report how many workers are
  running and queued beside the limit.
- `spawn` takes `speed` for codex, `fast` or `ultrafast`, and passes it as the
  service tier.
- `CREW_CODEX_MODEL`, `CREW_CODEX_EFFORT`, `CREW_CODEX_SPEED`, `CREW_AGY_MODEL`
  and `CREW_AGY_EFFORT` set what a spawn gets when it names none. `providers`
  lists them as each provider's `defaults`, and a job view carries the model,
  effort and speed crew chose.
- The `delegate` skill says how to choose the number of workers from what they
  do and what the machine has, how to brief workers whose builds run on another
  machine, and when to change model, effort and speed.

## 0.2.1

- The marketplace moved to `autistic-computer/plugins`.

## 0.2.0

- Server instructions, the `providers` and `spawn` descriptions, and every
  skill now tell Claude to use crew only when the user asks for Codex, Gemini,
  or agy by name, never on its own initiative or for a generic review or
  research request.
- Fewer pushes: `spawn` now defaults to `push: "tagged"`, which relays only
  `FINDING`, `BLOCKED`, and `QUESTION` (notes and `DECISION` stay on the
  board), and `CREW_PUSH_INTERVAL_MS` defaults to 15000 so more entries share
  one push.
- A final answer reaches the orchestrator once. The completion entry is one
  line with the answer's first line, not the answer; a pushed entry is clipped
  to 600 characters (was 1500); and the note on every push is one line.
- `wait` returns each job's `final_head` (its opening lines) and `final_chars`
  instead of `final`. Pass `full: true` for the whole answers, or read one with
  `result`. Nothing is pushed for a job while a `wait` holds it.
- A spawn past `CREW_MAX_JOBS` is queued (status `queued`) and starts when a
  worker finishes, instead of failing after the prompt was sent. `providers`
  reports the limit as `limits.max_running`.
- `status` lists queued and running jobs and counts the settled ones in
  `settled`; `all: true` lists them. Job views leave out empty fields, and
  `spawn` returns `push` only when pushing is not working.
- `file://` links in worker messages and final answers are rewritten to
  `path:line` relative to the job's working directory.
- The `review` and `research` contracts yield to an output format the prompt
  sets. The board contract asks for one- or two-sentence findings, forbids
  announcing a plan or skill, and narrows `DECISION:`.
- agy `read-only`: the worker is told it can read files by path and cannot
  search or use the shell, `providers` says the same, and a `denied` job names
  the likely cause and where its partial answer is.

## 0.1.0

- First release: an MCP server with Claude Code as the orchestrator and other
  agents' CLIs as workers. Providers: `codex` (OpenAI Codex CLI) and `agy`
  (Google Antigravity CLI, Gemini).
- Tools: `providers`, `spawn`, `wait`, `board`, `status`, `result`, `cancel`.
  `spawn` modes `ask`, `review`, `research`, and `handoff` append a reporting
  contract to the worker's prompt.
- Message board: every message a worker sends while it runs becomes a board
  entry, and new entries are pushed into the Claude Code session over its inbox
  socket.
- MCP 2026-07-28 and 2025-11-25 on one process; the Tasks extension for `wait`;
  the Skills extension serving `delegate`, `review`, `research`, `handoff`;
  `outputSchema` and `structuredContent` on every tool.
