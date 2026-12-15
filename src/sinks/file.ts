import { join, resolve } from "node:path";
import { guard } from "../safety.js";
import type { CaptureEnvelope } from "../trace/models.js";
import { ensureDir, writeJson } from "./atomic.js";
import type { Sink } from "./base.js";
import { type CaptureLayout, captureRelpath, resolveLayout, safeSegment } from "./layout.js";
import { resolveBase } from "./paths.js";

export interface FileSinkOptions {
  base?: string | undefined;
  layout?: CaptureLayout | undefined;
}
export class FileSink implements Sink {
  readonly base: string | null;
  readonly layout: CaptureLayout | null;
  constructor(options: FileSinkOptions | string = {}) {
    this.base = typeof options === "string" ? options : (options.base ?? null);
    this.layout = typeof options === "string" ? null : (options.layout ?? null);
  }
  suiteDir(e: CaptureEnvelope): string {
    return join(resolve(resolveBase(this.base)), "captures", safeSegment(e.suite));
  }
  write(e: CaptureEnvelope): string | null {
    return guard("write capture", () => {
      const parts = captureRelpath(e, resolveLayout(this.layout)).split("/");
      const name = parts.pop();
      if (!name) throw new Error("invalid capture path");
      const dir = ensureDir(resolveBase(this.base), "captures", ...parts);
      return writeJson(dir, name, e);
    });
  }
}
