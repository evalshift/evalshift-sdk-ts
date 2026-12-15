export {
  type AgentOptions,
  capture,
  type Session,
  type SessionOptions,
} from "./capture/api.js";
export {
  type ModelCallOptions,
  type ModelCallRecorder,
  type ModelUsage,
  type RecordModelCallOptions,
  recordModelCall,
} from "./capture/model.js";
export type { ToolOptions } from "./capture/tool.js";
export { type ConfigureOptions, configure, SinkConfigurationError } from "./config.js";
export type { Redactor, RedactSetting } from "./redaction/base.js";
export { defaultRedactor } from "./redaction/defaults.js";
export type { Sink } from "./sinks/base.js";
export { FileSink, type FileSinkOptions } from "./sinks/file.js";
export type { CaptureLayout } from "./sinks/layout.js";
export { MemorySink } from "./sinks/memory.js";
export type { CaptureEnvelope, TraceEvent } from "./trace/models.js";
export { SCHEMA_VERSION } from "./trace/schema.js";

/** Disk and memory writes are synchronous. Flushing does not drain MemorySink. */
export async function flushCaptures(_timeoutMs?: number): Promise<boolean> {
  return true;
}
