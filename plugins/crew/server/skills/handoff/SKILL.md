---
name: handoff
description: Hand an implementation task to another coding agent with write access to the repo, using crew spawn with mode handoff. Use only when the user asks Codex, Gemini, or agy by name to implement, fix, or build something.
---

# Handoff: delegate an implementation task

`spawn` with `mode: "handoff"`. The worker gets `workspace-write` access: it may create, edit, and delete files and run commands in the working directory.

## Access

- `network: true` (codex) keeps the filesystem sandbox and lets the worker reach the network. `workspace-write` blocks the network by default, so any task that has to hit a cloud API, a database, or a tunnel needs it. Without it those commands fail and the worker reports back a useless "unsure".
- `access: "full"` removes the sandbox. Use it only when the user asks. Prefer `network: true` when the task just needs to reach something.
- With `resume`, access is taken from this call, not from the earlier run. Pass `network` or `access` again if you still want them.
- agy has no filesystem sandbox at any write level. Give it write tasks only in a tree you can reset.

## What to send

The worker cannot see this conversation. The task has to stand alone: the files to touch, the behavior or contract to satisfy, what must not change, and the gates to run as exact commands.

- Spec the contract, not the literal. A spec'd literal (a hard-coded key, a pasted SQL string) gets implemented literally even when a generic path is simpler. Describe the outcome and let the worker pick the shape.
- Check that every file, symbol, table, or migration the task names still exists before you send. The worker is told to stop on a mismatch, but a stale spec still burns the run.
- Boot whatever the gates need first (database, cache, env vars) and say so in the task. A gate whose service is missing comes back BLOCKED and the round has to be repeated.
- Send fix rounds as a fresh job carrying the complete fix list, not `resume`. A fresh run reads the list cold; a resumed one reasons from the spec that produced the bugs.

The mode appends a verification contract: name the exact command and exit code for each gate claimed, mark env-gated or skipped tests as SKIPPED and gates missing a service or credential as BLOCKED, name the build target and feature flags compiled, halt when the task names something missing from the working tree, and disclose every deviation.

## One writer per tree

Do not run two write-capable jobs in the same working directory. Spawn each with `worktree: true`, or run them one after another. A worktree job starts from the tree as it is at the spawn, uncommitted and untracked files included, but not ignored files: a build in it starts cold.

## When it finishes

- Report the worker's final message as written. Do not re-implement or quietly finish its work.
- `result` lists the files the job changed. Tell the user which. Without a worktree, that list is everything that changed in the repository while the job ran, other agents' edits included.
- For a worktree job, re-run the gates in the worktree (its path is the job's `cwd`), then `apply` to bring the changes into the original tree, or `discard` to drop them. `apply` is all or nothing; on a conflict it saves the patch and applies none of it.
- If the job is `failed` or `denied`, report that and stop. Do not substitute your own implementation without saying so.
- **The worker's gate table is a set of claims, not facts.** Before you tell the user the work is green, re-run the gates yourself. Run env-gated tests with the gate on. Grep the diff for tests that early-return on a missing env var or feature flag: a suite that self-skips proves nothing. Grep the diff for anything the rest of the repo no longer references: a stale spec gets dead objects faithfully resurrected. A compile can succeed against a target the build does not ship.
