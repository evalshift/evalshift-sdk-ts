import { lstatSync, readdirSync, rmdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { compareCodePoints } from "../json/canonical.js";
import { failOpen, guard } from "../safety.js";
import { isConversationDir } from "../sinks/layout.js";

interface File {
  path: string;
  mtime: number;
}
interface Unit {
  files: File[];
  folder?: string;
}
function byAge(a: File, b: File) {
  return a.mtime - b.mtime || compareCodePoints(a.path, b.path);
}
function byNewest(a: Unit, b: Unit) {
  return (
    (a.files.at(-1)?.mtime ?? 0) - (b.files.at(-1)?.mtime ?? 0) ||
    compareCodePoints(a.files[0]?.path ?? "", b.files[0]?.path ?? "")
  );
}

function scan(directory: string): Unit[] {
  const units: Unit[] = [];
  if (!lstatSync(directory).isDirectory()) return units;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    failOpen("scan capture", () => {
      const path = join(directory, entry.name);
      if (entry.isFile() && entry.name.endsWith(".json")) {
        units.push({ files: [{ path, mtime: lstatSync(path).mtimeMs / 1000 }] });
      } else if (entry.isDirectory() && isConversationDir(entry.name)) {
        const files: File[] = [];
        for (const turn of readdirSync(path, { withFileTypes: true })) {
          if (!turn.isFile() || !turn.name.endsWith(".json")) continue;
          const file = join(path, turn.name);
          files.push({ path: file, mtime: lstatSync(file).mtimeMs / 1000 });
        }
        if (files.length) units.push({ folder: path, files: files.sort(byAge) });
      }
    });
  }
  return units.sort(byNewest);
}

/** Apply expiry per turn. Then prefer intact conversations, newest activity first. */
export function evict(
  directory: string,
  max: number | null,
  ttl: number | null,
  now: number,
  remove: (path: string) => void = unlinkSync,
): string[] {
  if (max === null && ttl === null) return [];
  const units = guard("scan suite", () => scan(directory)) ?? [];
  const doomed = new Set<string>();
  const survivors: Unit[] = [];
  for (const unit of units) {
    const files = unit.files.filter(({ path, mtime }) => {
      if (ttl === null || now - mtime <= ttl) return true;
      doomed.add(path);
      return false;
    });
    if (files.length) survivors.push({ files });
  }
  if (max !== null) {
    let remaining = max;
    for (const unit of survivors.sort(byNewest).reverse()) {
      const drop = Math.max(0, unit.files.length - remaining);
      for (const file of unit.files.slice(0, drop)) doomed.add(file.path);
      remaining = Math.max(0, remaining - unit.files.length);
    }
  }
  const removed: string[] = [];
  for (const { files, folder } of units) {
    let hit = false;
    for (const file of files) {
      if (!doomed.has(file.path)) continue;
      hit = true;
      failOpen("evict capture", () => {
        remove(file.path);
        removed.push(file.path);
      });
    }
    if (folder && hit) failOpen("remove empty conversation folder", () => rmdirSync(folder));
  }
  return removed;
}
