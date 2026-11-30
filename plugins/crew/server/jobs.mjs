// Job manager: one job is one worker process. It spawns the provider's CLI,
// turns its event stream into board entries as they arrive, and settles the job
// with a final status when the process exits.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";

import { classify, TERMINAL_KINDS } from "./board.mjs";
import { amendmentNote, amendmentPrompt, composePrompt } from "./contracts.mjs";
import * as git from "./git.mjs";
import { tidyLinks } from "./links.mjs";

// `push: "tagged"` interrupts the orchestrator only for what it may have to act on
// now. Notes and DECISION entries stay on the board, where `board` reads them.
const PUSHED_WHEN_TAGGED = new Set(["finding", "blocked", "question"]);

const KILL_GRACE_MS = 3000;

export const RUNNING_LIMIT_DEFAULT = 6;
export const RUNNING_LIMIT_MAX = 64;

const WORKTREE_SUFFIX_BYTES = 3;

export function addUsage(sum, usage) {
  const total = { ...(sum ?? {}) };
  for (const [key, value] of Object.entries(usage ?? {})) {
    if (Number.isFinite(value)) {
      total[key] = (total[key] ?? 0) + value;
    }
  }
  return total;
}

function tokenWeight(usage) {
  return Object.values(usage ?? {}).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function firstLine(text, max = 160) {
  const line = String(text ?? "").trim().split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

function tail(text, max = 4000) {
  return text.length > max ? text.slice(-max) : text;
}

// Workers must not reach the orchestrator's inbox on their own: the server is
// the only relay, and it labels what it relays. Drop the socket and its token.
function workerEnv(env) {
  const clean = { ...env };
  for (const key of Object.keys(clean)) {
    if (key.startsWith("CLAUDE_CODE_MESSAGING_")) {
      delete clean[key];
    }
  }
  return clean;
}

export function isTerminal(job) {
  return TERMINAL_KINDS.has(job.status);
}

function runSeconds(job, now = Date.now()) {
  return job.startedAt ? Math.round(((job.endedAt ?? now) - job.startedAt) / 1000) : 0;
}

/**
 * The public, JSON-safe view of a job. Fields with nothing to say are left
 * out: the orchestrator pays for every key of every job it lists.
 */
export function summarize(job, now = Date.now()) {
  const view = {
    job_id: job.id,
    provider: job.provider,
    mode: job.mode,
    label: job.label,
    status: job.status,
    access: job.access,
    model: job.model,
    effort: job.effort,
    speed: job.speed,
    cwd: job.cwd,
    worktree: job.worktree ? job.worktree.path : null,
    worktree_state: job.worktree?.state ?? null,
    files_changed: job.changes ? job.changes.length : null,
    amendments: job.amendments || null,
    session_id: job.sessionId,
    started_at: new Date(job.startedAt ?? job.createdAt).toISOString(),
    elapsed_s: runSeconds(job, now),
    messages: job.messages,
    last_activity: job.lastActivity,
    usage: job.usage,
    exit_code: job.exitCode,
    error: job.error
  };
  // What a settled job was last doing is its answer, which has its own field.
  if (isTerminal(job)) {
    delete view.last_activity;
  }
  for (const key of Object.keys(view)) {
    if (view[key] === null || view[key] === undefined) {
      delete view[key];
    }
  }
  return view;
}

/** The few fields that say how a job ended, for a result that lists several jobs. */
export function outcome(job) {
  const view = { job_id: job.id, provider: job.provider, label: job.label, status: job.status, elapsed_s: runSeconds(job), error: job.error };
  for (const key of Object.keys(view)) {
    if (view[key] === null) {
      delete view[key];
    }
  }
  return view;
}

/** The opening lines of a final answer: enough to read a verdict, not the review. */
export function finalHead(text, { maxLines = 3, maxChars = 400 } = {}) {
  const lines = String(text ?? "").split("\n").map((line) => line.trim()).filter(Boolean).slice(0, maxLines);
  const head = lines.join("\n");
  return head.length > maxChars ? `${head.slice(0, maxChars)}…` : head;
}

export class Jobs extends EventEmitter {
  #jobs = new Map();
  #counter = 0;
  #board;
  #providers;
  #maxRunning;
  #spawn;
  #env;
  #worktreeDir;
  #closing = false;

  constructor({ board, providers, maxRunning = RUNNING_LIMIT_DEFAULT, spawnImpl = spawn, env = process.env, worktreeDir = null }) {
    super();
    this.setMaxListeners(0);
    this.#board = board;
    this.#providers = providers;
    this.#maxRunning = maxRunning;
    this.#spawn = spawnImpl;
    this.#env = env;
    this.#worktreeDir = worktreeDir ?? path.join(os.tmpdir(), "crew", "worktrees");
  }

  get(id) {
    return this.#jobs.get(id) ?? null;
  }

  list() {
    return [...this.#jobs.values()];
  }

  get maxRunning() {
    return this.#maxRunning;
  }

  setMaxRunning(limit) {
    assert.ok(Number.isInteger(limit), `running limit must be an integer, got ${limit}`);
    assert.ok(limit >= 1, `running limit must be at least 1, got ${limit}`);
    assert.ok(limit <= RUNNING_LIMIT_MAX, `running limit must be at most ${RUNNING_LIMIT_MAX}, got ${limit}`);
    this.#maxRunning = limit;
    this.#drain();
  }

  counts() {
    const jobs = this.list();
    return {
      running: jobs.filter((job) => job.status === "running").length,
      queued: jobs.filter((job) => job.status === "queued").length
    };
  }

  /** Jobs that have not settled: running, or queued behind the limit. */
  active() {
    return this.list().filter((job) => !isTerminal(job));
  }

  #runningCount() {
    return this.list().filter((job) => job.status === "running").length;
  }

  /**
   * @param {object} spec
   * @param {string} spec.provider  @param {string} spec.prompt  @param {string} spec.mode
   * @param {string} spec.access  @param {string} spec.cwd  @param {"all"|"tagged"|"off"} spec.push
   * @param {string} [spec.model]  @param {string} [spec.effort]  @param {"default"|"fast"|"ultrafast"} [spec.speed]
   * @param {boolean} [spec.network]
   * @param {boolean} [spec.webSearch]  @param {string} [spec.resume]  @param {string} [spec.label]
   * @param {boolean} [spec.worktree]  @param {string[]} [spec.readDirs]  @param {{path: string, text: string}[]} [spec.rules]
   */
  start(spec) {
    const provider = this.#providers[spec.provider];
    const invocation = this.#invocation(spec, spec.prompt);
    const id = `j${this.#counter + 1}`;
    const worktree = spec.worktree ? this.#cutWorktree(id, spec.cwd) : null;
    this.#counter += 1;
    const cwd = worktree ? worktree.cwd : spec.cwd;
    const now = Date.now();
    const job = {
      id,
      provider: provider.name,
      mode: spec.mode,
      label: spec.label ?? null,
      access: spec.access,
      model: spec.model ?? null,
      effort: spec.effort ?? null,
      speed: spec.speed ?? null,
      cwd,
      push: spec.push,
      status: "queued",
      createdAt: now,
      startedAt: null,
      endedAt: null,
      sessionId: spec.resume ?? null,
      final: null,
      error: null,
      exitCode: null,
      usage: null,
      priorUsage: null,
      messages: 0,
      lastActivity: "queued",
      lastActivityAt: now,
      lastMessage: null,
      result: null,
      errors: [],
      logTail: "",
      cancelRequested: false,
      spawnError: null,
      child: null,
      killTimer: null,
      parseState: {},
      request: spec.prompt,
      spec: { ...spec, cwd },
      worktree: worktree ? { path: worktree.path, root: worktree.root, base: worktree.base, state: "open" } : null,
      watch: null,
      changes: null,
      changesError: null,
      amendments: 0,
      pendingAmend: null,
      invocation,
      promptHead: firstLine(spec.prompt)
    };
    this.#jobs.set(job.id, job);

    // Over the limit, the job waits its turn. Rejecting it instead made the
    // orchestrator resend the whole prompt: seven long briefs in one session.
    if (this.#runningCount() >= this.#maxRunning) {
      const ahead = this.list().filter((other) => other.status === "queued").length - 1;
      this.#board.post({
        job: job.id,
        provider: job.provider,
        kind: "queued",
        text: `waiting for a free slot (limit ${this.#maxRunning} running, ${ahead} queued ahead) · ${job.promptHead}`,
        push: false
      });
    } else {
      this.#launch(job);
    }
    return job;
  }

  #invocation(spec, request) {
    const provider = this.#providers[spec.provider];
    const prompt = composePrompt({
      prompt: request,
      mode: spec.mode,
      rules: spec.rules ?? [],
      providerNote: provider.promptNote({ access: spec.access, readDirs: spec.readDirs ?? [] })
    });
    return provider.build({ ...spec, prompt });
  }

  #cutWorktree(id, cwd) {
    const real = realpathSync(cwd);
    const root = git.repoRoot(real);
    if (!root) {
      throw new Error(`\`worktree\` needs a git repository, and ${cwd} is not in one.`);
    }
    const dir = path.join(this.#worktreeDir, path.basename(root), `${id}-${randomBytes(WORKTREE_SUFFIX_BYTES).toString("hex")}`);
    const { base } = git.createWorktree({ root, dir });
    return { path: dir, root, base, cwd: path.join(dir, path.relative(root, real)) };
  }

  #watch(job) {
    if (job.access === "read-only") {
      return null;
    }
    if (job.worktree) {
      return { root: job.worktree.path, base: job.worktree.base };
    }
    const root = git.repoRoot(job.cwd);
    if (!root) {
      return null;
    }
    try {
      return { root, base: git.snapshot(root) };
    } catch (error) {
      job.changesError = error.message;
      return null;
    }
  }

  #launch(job, { relaunch = false } = {}) {
    const provider = this.#providers[job.provider];
    const invocation = job.invocation;
    job.invocation = null;
    job.status = "running";
    if (!relaunch) {
      job.startedAt = Date.now();
      job.watch = this.#watch(job);
    }
    job.lastActivity = relaunch ? "resuming with the amendment" : "starting";
    job.lastActivityAt = Date.now();

    const hasStdin = invocation.stdin != null;
    let child;
    try {
      child = this.#spawn(provider.bin(this.#env), invocation.args, {
        cwd: job.cwd,
        env: workerEnv(this.#env),
        stdio: [hasStdin ? "pipe" : "ignore", "pipe", "pipe"],
        // Own process group, so cancelling takes the worker's shells down with it.
        detached: process.platform !== "win32",
        shell: provider.shell,
        windowsHide: true
      });
    } catch (error) {
      job.spawnError = error;
      this.#finish(job, null, null);
      return;
    }
    job.child = child;

    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const drained = new Promise((resolve) => lines.once("close", resolve));
    lines.on("line", (line) => {
      if (!line.trim()) {
        return;
      }
      let events;
      try {
        events = provider.parse(line, job.parseState);
      } catch (error) {
        events = [{ type: "log", text: `unparsed event: ${error.message}` }];
      }
      for (const event of events) {
        this.#onEvent(job, event);
      }
    });
    child.stderr.on("data", (chunk) => {
      job.logTail = tail(job.logTail + chunk);
    });
    if (hasStdin) {
      child.stdin.on("error", () => {});
      child.stdin.end(invocation.stdin, "utf8");
    }
    child.once("error", (error) => {
      job.spawnError = error;
      this.#finish(job, null, null);
    });
    child.once("close", (code, signal) => {
      drained.then(() => this.#finish(job, code, signal));
    });

    if (!relaunch) {
      this.#board.post({ job: job.id, provider: job.provider, kind: "started", text: job.promptHead, push: false });
    }
  }

  /** Start queued jobs, oldest first, while there is room under the limit. */
  #drain() {
    if (this.#closing) {
      return;
    }
    for (const job of this.list()) {
      if (this.#runningCount() >= this.#maxRunning) {
        return;
      }
      if (job.status === "queued") {
        this.#launch(job);
      }
    }
  }

  #onEvent(job, event) {
    job.lastActivityAt = Date.now();
    switch (event.type) {
      case "session":
        job.sessionId = event.id;
        break;
      case "message": {
        const text = tidyLinks(String(event.text ?? "").trim(), job.cwd);
        if (!text) {
          break;
        }
        const kind = classify(text);
        const push = job.push === "all" || (job.push === "tagged" && PUSHED_WHEN_TAGGED.has(kind));
        job.messages += 1;
        job.lastMessage = text;
        job.lastActivity = firstLine(text);
        this.#board.post({ job: job.id, provider: job.provider, kind, text, push });
        break;
      }
      case "activity":
        job.lastActivity = event.text;
        break;
      case "usage":
        job.usage = this.#providers[job.provider].usageKind === "cumulative" ? event.usage : addUsage(job.priorUsage, event.usage);
        break;
      case "result":
        job.result = event;
        break;
      case "error":
        job.errors.push(event.text);
        break;
      case "log":
        job.logTail = tail(`${job.logTail}${event.text}\n`);
        break;
      default:
        break;
    }
  }

  #finish(job, code, signal) {
    if (isTerminal(job)) {
      return;
    }
    clearTimeout(job.killTimer);
    if (job.pendingAmend !== null && !job.cancelRequested && !job.spawnError && !this.#closing) {
      this.#relaunch(job);
      return;
    }
    const provider = this.#providers[job.provider];
    const neverRan = job.status === "queued";
    job.endedAt = Date.now();
    job.exitCode = code;
    job.child = null;
    job.invocation = null;
    job.final = tidyLinks((job.result?.text ?? "").trim(), job.cwd) || job.lastMessage || null;
    const seconds = runSeconds(job);
    if (job.watch) {
      try {
        job.changes = git.changedFiles(job.watch.root, job.watch.base, git.snapshot(job.watch.root));
      } catch (error) {
        job.changesError = error.message;
      }
    }
    const changed = job.changes?.length ? plural(job.changes.length, "file") + " changed" : null;
    const logs = job.logTail.trim().split("\n").slice(-6).join("\n");
    const kept = job.final ? ` What it said before that: result(job_id="${job.id}").` : "";

    let text;
    if (job.cancelRequested) {
      job.status = "cancelled";
      text = neverRan ? "cancelled before it started" : `cancelled after ${seconds}s`;
    } else if (job.spawnError) {
      job.status = "failed";
      job.error =
        job.spawnError.code === "ENOENT"
          ? `${provider.bin(this.#env)} not found on PATH. To install: ${provider.install}.`
          : job.spawnError.message;
      text = `failed to start: ${job.error}`;
    } else if (job.result?.denied?.length) {
      // The worker hit a permission prompt nobody could answer. Whatever it
      // said before that is partial, so do not let it pass as a finished run.
      job.status = "denied";
      const hint =
        provider.deniedHint?.(job.result.denied, { access: job.access }) ??
        'Retry with access="workspace-write", or narrow the task to reading files.';
      job.error = `${job.provider} needed a permission a headless run cannot grant (${job.result.denied.join(", ")}). ${hint}${kept}`;
      text = `stopped after ${seconds}s: ${job.error}`;
    } else if (code !== 0 || signal || job.result?.ok === false || !job.final) {
      job.status = "failed";
      job.error =
        job.errors.join("; ") ||
        logs ||
        (code === 0 ? "exited cleanly without an answer" : `exited with ${signal ?? `code ${code}`}`);
      text = `failed after ${seconds}s: ${job.error}`;
    } else {
      job.status = "done";
      // The answer itself stays out of this entry. It used to ride along, so
      // one review reached the orchestrator three times: as mid-run findings,
      // clipped in this push, and whole from `wait` or `result`. Now it is
      // read once, from `result`; this entry carries only its opening line.
      text = [
        [`finished in ${seconds}s`, plural(job.messages, "message"), changed, `${job.final.length}-char answer: result(job_id="${job.id}")`].filter(Boolean).join(" · "),
        `> ${firstLine(job.final)}`
      ].join("\n");
    }
    if (changed && job.status !== "done") {
      text = `${text}\n${changed}: result(job_id="${job.id}")`;
    }

    this.#board.post({ job: job.id, provider: job.provider, kind: job.status, text, push: job.push !== "off" });
    this.emit("settled", job);
    this.#drain();
  }

  #relaunch(job) {
    const provider = this.#providers[job.provider];
    const text = job.pendingAmend;
    job.pendingAmend = null;
    job.amendments += 1;
    if (provider.usageKind !== "cumulative") {
      job.priorUsage = job.usage;
    }
    job.result = null;
    job.lastMessage = null;
    job.errors = [];
    job.parseState = {};
    job.child = null;
    job.exitCode = null;
    if (job.sessionId) {
      job.invocation = provider.build({ ...job.spec, prompt: amendmentPrompt(text), resume: job.sessionId });
    } else {
      job.request = `${job.request}\n\n${amendmentNote(text)}`;
      job.invocation = this.#invocation(job.spec, job.request);
    }
    this.#launch(job, { relaunch: true });
  }

  amend(id, text) {
    const job = this.#jobs.get(id);
    assert.ok(job && !isTerminal(job), `amend needs a queued or running job, got ${id}`);
    this.#board.post({ job: job.id, provider: job.provider, kind: "amended", text: firstLine(text), push: false });
    if (job.status === "queued") {
      job.request = `${job.request}\n\n${amendmentNote(text)}`;
      job.invocation = this.#invocation(job.spec, job.request);
      job.amendments += 1;
      return "rewritten";
    }
    const restarting = job.pendingAmend !== null;
    job.pendingAmend = restarting ? `${job.pendingAmend}\n\n${text}` : text;
    if (!restarting) {
      this.#kill(job, "SIGTERM");
      job.killTimer = setTimeout(() => this.#kill(job, "SIGKILL"), KILL_GRACE_MS);
      job.killTimer.unref?.();
    }
    return job.sessionId ? "resuming" : "restarting";
  }

  closeWorktree(id, { apply }) {
    const job = this.#jobs.get(id);
    assert.ok(job?.worktree && isTerminal(job) && job.worktree.state === "open", `closeWorktree needs a settled job with an open worktree, got ${id}`);
    const { root, path: dir, base } = job.worktree;
    let applied = [];
    if (apply) {
      const end = git.snapshot(dir);
      applied = git.changedFiles(dir, base, end);
      git.applyBetween({ from: base, to: end, source: dir, target: root });
    }
    git.removeWorktree(root, dir);
    job.worktree.state = apply ? "applied" : "discarded";
    return { applied, into: root };
  }

  usageTotals() {
    const totals = {};
    const latestBySession = new Map();
    for (const job of this.list()) {
      const entry = (totals[job.provider] ??= { jobs: 0, tokens: {} });
      if (job.status !== "queued") {
        entry.jobs += 1;
      }
      if (!job.usage) {
        continue;
      }
      if (this.#providers[job.provider].usageKind === "cumulative" && job.sessionId) {
        const key = `${job.provider}:${job.sessionId}`;
        const seen = latestBySession.get(key);
        if (!seen || tokenWeight(job.usage) >= tokenWeight(seen.usage)) {
          latestBySession.set(key, job);
        }
      } else {
        entry.tokens = addUsage(entry.tokens, job.usage);
      }
    }
    for (const job of latestBySession.values()) {
      totals[job.provider].tokens = addUsage(totals[job.provider].tokens, job.usage);
    }
    return totals;
  }

  #kill(job, signal) {
    const child = job.child;
    if (!child?.pid) {
      return;
    }
    try {
      if (process.platform === "win32") {
        // Windows has no process groups to signal; taskkill /T takes the tree.
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => child.kill(signal));
      } else {
        process.kill(-child.pid, signal);
      }
    } catch {
      try {
        child.kill(signal);
      } catch {
        // Already gone.
      }
    }
  }

  cancel(id) {
    const job = this.#jobs.get(id);
    if (!job || isTerminal(job)) {
      return job ?? null;
    }
    job.cancelRequested = true;
    if (job.status === "queued") {
      this.#finish(job, null, null);
      return job;
    }
    this.#kill(job, "SIGTERM");
    job.killTimer = setTimeout(() => this.#kill(job, "SIGKILL"), KILL_GRACE_MS);
    job.killTimer.unref?.();
    return job;
  }

  /** Resolve once every listed job has settled (or, with `any`, one that was running), or on timeout or abort. */
  wait(ids, { signal = null, timeoutMs = 0, any = false } = {}) {
    const pending = () => ids.filter((id) => !isTerminal(this.#jobs.get(id)));
    const watched = pending();
    const done = () => (any ? watched.length === 0 || watched.some((id) => isTerminal(this.#jobs.get(id))) : pending().length === 0);
    return new Promise((resolve) => {
      if (done() || signal?.aborted) {
        resolve({ pending: pending() });
        return;
      }
      let timer = null;
      const finish = () => {
        this.off("settled", onSettled);
        clearTimeout(timer);
        signal?.removeEventListener("abort", finish);
        resolve({ pending: pending() });
      };
      const onSettled = () => {
        if (done()) {
          finish();
        }
      };
      this.on("settled", onSettled);
      if (timeoutMs > 0) {
        timer = setTimeout(finish, timeoutMs);
      }
      signal?.addEventListener("abort", finish, { once: true });
    });
  }

  /** Stop every worker. The client gives a stdio server about half a second to exit. */
  shutdown({ graceMs = 250 } = {}) {
    this.#closing = true;
    const running = this.active().filter((job) => job.status === "running");
    for (const job of running) {
      job.cancelRequested = true;
      this.#kill(job, "SIGTERM");
    }
    if (!running.length) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      setTimeout(() => {
        for (const job of running) {
          this.#kill(job, "SIGKILL");
        }
        resolve();
      }, graceMs);
    });
  }
}
