import { AsyncLocalStorage } from "node:async_hooks";
import { ENV } from "../config.js";
import { sha256Hex } from "../json/hash.js";
import { seams } from "../seams.js";
import { slot } from "../state.js";
import { strip } from "../text.js";
import type { CaptureEnvelope } from "../trace/models.js";

export type CaptureLayout = "flat" | "conversation";
const flat = slot("flatWrite", () => new AsyncLocalStorage<boolean>());
export function writingFlat<T>(fn: () => T): T {
  return flat.run(true, fn);
}
export function resolveLayout(explicit?: CaptureLayout | null): CaptureLayout {
  if (flat.getStore()) return "flat";
  return (
    explicit ??
    (strip(seams.env()[ENV.capture_layout] ?? "").toLowerCase() === "flat"
      ? "flat"
      : "conversation")
  );
}
export function conversationDir(id: string): string {
  return `conv_${sha256Hex(String(id)).slice(0, 16)}`;
}
export function isConversationDir(name: string): boolean {
  return /^conv_[a-f0-9]{16}$/u.test(name);
}
export function safeSegment(name: string): string {
  return (
    name
      .replace(/[\\/]/gu, "_")
      .replaceAll("..", "_")
      .replace(/^[. ]+|[. ]+$/gu, "") || "_"
  );
}

export function captureRelpath(
  e: Pick<CaptureEnvelope, "suite" | "capture_id" | "conversation_id">,
  layout: CaptureLayout,
): string {
  if (!/^[a-zA-Z0-9_-]+$/u.test(e.capture_id)) throw new Error("invalid capture id");
  const directory =
    layout === "conversation" && e.conversation_id !== null
      ? `${conversationDir(e.conversation_id)}/`
      : "";
  return `${safeSegment(e.suite)}/${directory}${e.capture_id}.json`;
}
