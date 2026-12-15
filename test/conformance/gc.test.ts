import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { evict } from "../../src/hygiene/gc.js";
import { runFamily } from "./harness.js";

runFamily("gc", {
  adapters: {
    evict_tree: ({ entries, max_captures, capture_ttl_seconds, now_ts }) => {
      const dir = mkdtempSync(join(tmpdir(), "es-gc-"));
      const rel = (path: string) => relative(dir, path).split(sep).join("/");
      try {
        for (const item of entries as ({ file: string; mtime: number } | { folder: string })[]) {
          if ("folder" in item) mkdirSync(join(dir, item.folder), { recursive: true });
          else {
            const file = join(dir, item.file);
            mkdirSync(dirname(file), { recursive: true });
            writeFileSync(file, "{}");
            utimesSync(file, item.mtime, item.mtime);
          }
        }
        const removed = evict(
          dir,
          max_captures as number | null,
          capture_ttl_seconds as number | null,
          Number(now_ts),
        ).map(rel);
        const files: string[] = [],
          folders: string[] = [];
        for (const item of readdirSync(dir, { recursive: true, withFileTypes: true })) {
          (item.isDirectory() ? folders : files).push(rel(join(item.parentPath, item.name)));
        }
        return { removed, files: files.sort(), folders: folders.sort() };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  },
});
