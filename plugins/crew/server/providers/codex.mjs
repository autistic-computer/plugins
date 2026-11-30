// OpenAI Codex CLI, driven through `codex exec --json`.
//
// The prompt travels over stdin (`-`) so quotes, backticks, and flags inside
// prose never cross a shell. stdout is one JSON event per line; the final
// answer is simply the last `agent_message` item before the process exits.

import { closeSync, fstatSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROLLOUT_TAIL_BYTES = 512 * 1024;
const ROLLOUT_DAYS_SCANNED = 2;
const ROLLOUTS_SCANNED = 8;
const MS_PER_SECOND = 1000;

const SANDBOX = {
  "read-only": "read-only",
  "workspace-write": "workspace-write",
  full: "danger-full-access"
};

const SERVICE_TIER = {
  fast: "priority",
  ultrafast: "ultrafast"
};

function numberedEntries(dir) {
  try {
    return readdirSync(dir)
      .filter((name) => /^\d+$/.test(name))
      .sort()
      .reverse()
      .map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

function newestRollouts(sessions) {
  const days = [];
  for (const year of numberedEntries(sessions)) {
    for (const month of numberedEntries(year)) {
      for (const day of numberedEntries(month)) {
        days.push(day);
        if (days.length === ROLLOUT_DAYS_SCANNED) {
          break;
        }
      }
      if (days.length === ROLLOUT_DAYS_SCANNED) {
        break;
      }
    }
    if (days.length === ROLLOUT_DAYS_SCANNED) {
      break;
    }
  }
  const files = days.flatMap((day) => {
    try {
      return readdirSync(day)
        .filter((name) => name.startsWith("rollout-") && name.endsWith(".jsonl"))
        .map((name) => path.join(day, name));
    } catch {
      return [];
    }
  });
  return files
    .map((file) => ({ file, mtime: statSync(file).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, ROLLOUTS_SCANNED)
    .map(({ file }) => file);
}

function lastRateLimits(file) {
  const fd = openSync(file, "r");
  try {
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - ROLLOUT_TAIL_BYTES);
    const buffer = Buffer.alloc(size - start);
    readSync(fd, buffer, 0, buffer.length, start);
    const lines = buffer.toString("utf8").split("\n");
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      if (!lines[index].includes('"rate_limits"')) {
        continue;
      }
      try {
        const event = JSON.parse(lines[index]);
        const limits = event.payload?.rate_limits;
        if (limits?.primary || limits?.secondary) {
          return { at: event.timestamp, limits };
        }
      } catch {
        continue;
      }
    }
    return null;
  } finally {
    closeSync(fd);
  }
}

function rateWindow(window, at) {
  if (!window) {
    return null;
  }
  const resetsAt = Number.isFinite(window.resets_at)
    ? window.resets_at * MS_PER_SECOND
    : Number.isFinite(window.resets_in_seconds)
      ? Date.parse(at) + window.resets_in_seconds * MS_PER_SECOND
      : null;
  return {
    used_percent: window.used_percent,
    window_minutes: window.window_minutes,
    resets_at: resetsAt === null || Number.isNaN(resetsAt) ? null : new Date(resetsAt).toISOString()
  };
}

export function readRateLimits(env = process.env) {
  const sessions = path.join(env.CODEX_HOME || path.join(os.homedir(), ".codex"), "sessions");
  for (const file of newestRollouts(sessions)) {
    const found = lastRateLimits(file);
    if (found) {
      return {
        source: "Codex's own session log",
        as_of: found.at ?? null,
        plan: found.limits.plan_type ?? null,
        primary: rateWindow(found.limits.primary, found.at),
        secondary: rateWindow(found.limits.secondary, found.at),
        limit_reached: found.limits.rate_limit_reached_type ?? null
      };
    }
  }
  return null;
}

function summarizeCommand(command) {
  // Codex wraps every command as `<shell> -lc '<command>'`; show the inside.
  const inner = /-lc\s+(['"])([\s\S]*)\1\s*$/.exec(command);
  return (inner ? inner[2] : command).replace(/\s+/g, " ").slice(0, 160);
}

export const codex = {
  name: "codex",
  title: "OpenAI Codex CLI",
  install: "npm install -g @openai/codex, then `codex login`",
  // Windows resolves the `codex.cmd` launcher through cmd.exe. Safe here
  // because only flags are on the command line; the prompt is on stdin.
  shell: process.platform === "win32",
  versionArgs: ["--version"],
  speeds: ["default", ...Object.keys(SERVICE_TIER)],
  usageKind: "cumulative",
  readDirsNote: "codex reads outside the working directory already, so read_dirs changes nothing for it.",
  access: {
    "read-only": "OS sandbox: can read the repo and run inspection commands, cannot write.",
    "workspace-write": "OS sandbox: can write inside the working directory. No network unless network=true.",
    full: "No sandbox: full filesystem and network."
  },

  bin(env = process.env) {
    return env.CREW_CODEX_BIN || "codex";
  },

  rateLimits(env = process.env) {
    try {
      return readRateLimits(env);
    } catch {
      return null;
    }
  },

  promptNote() {
    return null;
  },

  build({ prompt, access, model, effort, speed, network, webSearch, resume }) {
    const sandbox = SANDBOX[access];
    const shared = [];
    if (model) {
      shared.push("-m", model);
    }
    if (effort) {
      shared.push("-c", `model_reasoning_effort=${effort}`);
    }
    if (SERVICE_TIER[speed]) {
      shared.push("-c", `service_tier=${SERVICE_TIER[speed]}`);
    }
    // Omitting `web_search` leaves Codex's own default active, so turning it
    // off has to be explicit.
    shared.push("-c", webSearch === false ? "web_search=disabled" : "web_search=live");
    // `workspace-write` cuts the network along with the filesystem, which
    // silently dooms any task that has to reach a cloud API or a database.
    if (network && sandbox === "workspace-write") {
      shared.push("-c", "sandbox_workspace_write.network_access=true");
    }

    if (resume) {
      // `codex exec resume` takes no `-s`. Left alone it falls back to the
      // sandbox in config.toml, not the one this call asked for, so pin it.
      return {
        args: ["exec", "resume", resume, ...shared, "-c", `sandbox_mode=${sandbox}`, "--skip-git-repo-check", "--json", "-"],
        stdin: prompt
      };
    }
    return {
      args: ["exec", ...shared, "-s", sandbox, "--skip-git-repo-check", "--json", "-"],
      stdin: prompt
    };
  },

  /** @returns {Array<object>} normalized events for one stdout line */
  parse(line) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return [{ type: "log", text: line }];
    }
    switch (event.type) {
      case "thread.started":
        return [{ type: "session", id: event.thread_id }];
      case "turn.completed":
        return event.usage ? [{ type: "usage", usage: event.usage }] : [];
      case "turn.failed":
        return [{ type: "error", text: event.error?.message ?? "turn failed" }];
      case "error":
        return [{ type: "error", text: event.message ?? "error" }];
      case "item.started":
      case "item.completed": {
        const item = event.item ?? {};
        if (item.type === "agent_message") {
          return event.type === "item.completed" ? [{ type: "message", text: item.text ?? "" }] : [];
        }
        if (item.type === "command_execution") {
          const exit = item.exit_code == null ? "" : ` (exit ${item.exit_code})`;
          return [{ type: "activity", text: `$ ${summarizeCommand(item.command ?? "")}${exit}` }];
        }
        return item.type ? [{ type: "activity", text: item.type.replace(/_/g, " ") }] : [];
      }
      default:
        return [];
    }
  }
};
