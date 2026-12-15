import { isDuplicate, markSeen } from "../hygiene/dedup.js";
import { evict } from "../hygiene/gc.js";
import { failOpen, guard } from "../safety.js";
import { seams } from "../seams.js";
import type { CaptureEnvelope } from "../trace/models.js";
import type { Sink } from "./base.js";

interface Hygiene {
  dedup: boolean;
  maxCaptures: number | null;
  captureTtl: number | null;
}
export class HygieneSink implements Sink {
  constructor(
    readonly wrapped: Sink,
    private readonly options: Hygiene,
  ) {}
  write(envelope: CaptureEnvelope): ReturnType<Sink["write"]> {
    const { dedup, maxCaptures, captureTtl } = this.options;
    if (dedup && guard("dedup check", () => isDuplicate(envelope.suite, envelope.input_hash)))
      return null;
    const path = this.wrapped.write(envelope);
    if (dedup) failOpen("dedup mark", () => markSeen(envelope.suite, envelope.input_hash));
    // Only prune a directory explicitly owned by the sink, never an arbitrary return path.
    if (path && (maxCaptures !== null || captureTtl !== null)) {
      failOpen("enforce retention", () => {
        const dir = this.wrapped.suiteDir?.(envelope);
        if (dir) evict(dir, maxCaptures, captureTtl, seams.now());
      });
    }
    return path;
  }
}
