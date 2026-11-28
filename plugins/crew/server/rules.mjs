import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const RULES_FILE = path.join(".crew", "brief.md");

export function findRules(cwd) {
  const found = [];
  let dir = path.resolve(cwd);
  for (;;) {
    const file = path.join(dir, RULES_FILE);
    if (existsSync(file)) {
      const text = readFileSync(file, "utf8").trim();
      if (text) {
        found.unshift({ path: file, text });
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return found;
    }
    dir = parent;
  }
}
