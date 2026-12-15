import type { CaptureEnvelope } from "../trace/models.js";
export interface Sink {
  /** Return the persisted path for disk writes. In-memory sinks may return nothing. */
  // biome-ignore lint/suspicious/noConfusingVoidType: custom sinks may implement write without a return statement.
  write(envelope: CaptureEnvelope): string | null | void;
  suiteDir?(envelope: CaptureEnvelope): string;
}
