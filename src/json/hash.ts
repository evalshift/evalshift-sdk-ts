import { createHash } from "node:crypto";
import { canonicalJson, type JsonValue } from "./canonical.js";

/** Lowercase hex SHA-256 of the UTF-8 bytes of `text`. */
export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** The hash the CLI computes for `value`: SHA-256 over its canonical JSON. */
export function canonicalHash(value: JsonValue): string {
  return sha256Hex(canonicalJson(value));
}
