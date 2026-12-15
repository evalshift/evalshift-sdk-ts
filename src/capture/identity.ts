import { toUSVString } from "node:util";
import { debug, guard } from "../safety.js";

export interface Identity {
  readonly conversation_id: string | null;
  readonly turn_index: number | null;
  readonly parent_capture_id: string | null;
}

function id(value: unknown): string | null {
  return value == null ? null : guard("convert capture id", () => toUSVString(String(value)));
}

export function resolveIdentity(options: {
  conversationId?: unknown;
  turnIndex?: unknown;
  parentCaptureId?: unknown;
}): Identity {
  const { turnIndex } = options;
  const valid = typeof turnIndex === "number" && Number.isSafeInteger(turnIndex) && turnIndex >= 0;
  if (turnIndex != null && !valid) debug("ignored invalid turn index");
  return {
    conversation_id: id(options.conversationId),
    turn_index: valid ? turnIndex : null,
    parent_capture_id: id(options.parentCaptureId),
  };
}
