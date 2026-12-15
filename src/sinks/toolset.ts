import { lstatSync } from "node:fs";
import { join } from "node:path";
import type { NormalizedTool } from "../capture/toolset.js";
import { guard } from "../safety.js";
import { ensureDir, writeJson } from "./atomic.js";
import { resolveBase } from "./paths.js";

export const SIDECAR_SCHEMA_VERSION = "1.0.0";
export function toolsetPayload(tools: readonly NormalizedTool[], fingerprint: string) {
  return { schema_version: SIDECAR_SCHEMA_VERSION, fingerprint, tools };
}

export function writeToolset(
  base: string | null,
  tools: readonly NormalizedTool[],
  fingerprint: string,
): string | null {
  return guard("write toolset", () => {
    if (!/^sha256:[a-f0-9]{64}$/u.test(fingerprint)) return null;
    const dir = ensureDir(resolveBase(base), "toolsets");
    const name = `${fingerprint.slice(7)}.json`;
    const existing = lstatSync(join(dir, name), { throwIfNoEntry: false });
    if (existing) return existing.isFile() ? fingerprint : null;
    writeJson(dir, name, toolsetPayload(tools, fingerprint), true);
    return fingerprint;
  });
}
