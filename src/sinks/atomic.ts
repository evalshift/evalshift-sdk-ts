import {
  closeSync,
  fchmodSync,
  lstatSync,
  mkdirSync,
  openSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { failOpen } from "../safety.js";
import { seams } from "../seams.js";

/** Only descend through real directories below the configured root. */
export function ensureDir(base: string, ...segments: string[]): string {
  let dir = resolve(base);
  mkdirSync(dir, { recursive: true });
  for (const name of segments) {
    if (!name || name === "." || name === ".." || /[\\/]/u.test(name))
      throw new Error("invalid path segment");
    dir = join(dir, name);
    mkdirSync(dir, { recursive: true });
    if (!lstatSync(dir).isDirectory()) throw new Error("expected capture directory");
  }
  return dir;
}

export function writeJson(dir: string, name: string, value: unknown, sidecar = false): string {
  const path = join(dir, name);
  const tmp = join(dir, `.${seams.randomHex(16)}.json.tmp`);
  const fd = openSync(tmp, "wx", 0o600);
  try {
    try {
      if (sidecar) fchmodSync(fd, 0o644);
      writeFileSync(fd, JSON.stringify(value), "utf8");
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, path);
    return path;
  } catch (error) {
    failOpen("remove incomplete write", () => unlinkSync(tmp));
    throw error;
  }
}
