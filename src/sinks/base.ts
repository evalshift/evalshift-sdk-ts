import type { CaptureEnvelope } from "../trace/models.js";
export interface Sink {
  /** Return the persisted path for disk writes. In-memory sinks may return nothing. */
  write(envelope: CaptureEnvelope): string | null | void;
  suiteDir?(envelope: CaptureEnvelope): string;
}
