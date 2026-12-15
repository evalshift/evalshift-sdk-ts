import { sep } from "node:path";
import { ENV } from "../config.js";
import { seams } from "../seams.js";

export const DEFAULT_BASE = ".evalshift";

export function resolveBase(base: string | null = null): string {
  const path = base ?? seams.env()[ENV.dir] ?? DEFAULT_BASE;
  // Like pathlib, retain .. segments. Resolving them here can change meaning across symlinks.
  const parts = path.split(sep === "/" ? "/" : /[\\/]/u).filter((part) => part && part !== ".");
  const root =
    path.startsWith(sep.repeat(2)) && !path.startsWith(sep.repeat(3))
      ? sep.repeat(2)
      : path.startsWith(sep)
        ? sep
        : "";
  return root + parts.join(sep) || ".";
}
