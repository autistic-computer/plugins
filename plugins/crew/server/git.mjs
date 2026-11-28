import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const GIT_TIMEOUT_MS = 120_000;
const GIT_MAX_BUFFER = 512 * 1024 * 1024;
const SNAPSHOT_AUTHOR = {
  GIT_AUTHOR_NAME: "crew",
  GIT_AUTHOR_EMAIL: "crew@localhost",
  GIT_COMMITTER_NAME: "crew",
  GIT_COMMITTER_EMAIL: "crew@localhost"
};
const INHERITED_GIT_STATE = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX"];

export class GitError extends Error {}

function git(cwd, args, { env = {}, input } = {}) {
  const base = { ...process.env };
  for (const key of INHERITED_GIT_STATE) {
    delete base[key];
  }
  try {
    return execFileSync("git", args, {
      cwd,
      env: { ...base, ...env },
      input,
      encoding: "utf8",
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER,
      stdio: ["pipe", "pipe", "pipe"]
    });
  } catch (error) {
    const said = String(error.stderr ?? "").trim() || error.message;
    throw new GitError(`git ${args[0]}: ${said}`);
  }
}

export function repoRoot(cwd) {
  try {
    return git(cwd, ["rev-parse", "--show-toplevel"]).trim();
  } catch {
    return null;
  }
}

export function snapshot(root) {
  const scratch = mkdtempSync(path.join(os.tmpdir(), "crew-index-"));
  const index = path.join(scratch, "index");
  try {
    const live = path.resolve(root, git(root, ["rev-parse", "--git-path", "index"]).trim());
    if (existsSync(live)) {
      copyFileSync(live, index);
    }
    const env = { GIT_INDEX_FILE: index };
    git(root, ["add", "-A", "--", "."], { env });
    return git(root, ["write-tree"], { env }).trim();
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function changedFiles(root, from, to) {
  const fields = git(root, ["diff-tree", "-r", "-z", "--no-renames", "--name-status", from, to]).split("\0").filter(Boolean);
  const files = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    files.push(`${fields[index]} ${fields[index + 1]}`);
  }
  return files;
}

export function createWorktree({ root, dir }) {
  const tree = snapshot(root);
  let head = null;
  try {
    head = git(root, ["rev-parse", "--verify", "HEAD^{commit}"]).trim();
  } catch {
    head = null;
  }
  const headTree = head ? git(root, ["rev-parse", `${head}^{tree}`]).trim() : null;
  const commit =
    tree === headTree
      ? head
      : git(root, ["commit-tree", tree, ...(head ? ["-p", head] : []), "-m", "crew: the tree as it was when the job was spawned"], {
          env: SNAPSHOT_AUTHOR
        }).trim();
  mkdirSync(path.dirname(dir), { recursive: true });
  git(root, ["worktree", "add", "--detach", dir, commit]);
  return { base: tree };
}

export function applyBetween({ from, to, source, target }) {
  const patch = git(source, ["diff", "--binary", from, to]);
  if (!patch.trim()) {
    return;
  }
  try {
    git(target, ["apply", "--check", "--whitespace=nowarn", "-"], { input: patch });
  } catch (error) {
    const saved = `${source.replace(/\/+$/, "")}.patch`;
    writeFileSync(saved, patch);
    throw new GitError(`${error.message}\nNothing was applied. The patch is at ${saved}; \`git apply --3way\` it yourself, or fix the worktree and apply again.`);
  }
  git(target, ["apply", "--whitespace=nowarn", "-"], { input: patch });
}

export function removeWorktree(root, dir) {
  git(root, ["worktree", "remove", "--force", dir]);
}
