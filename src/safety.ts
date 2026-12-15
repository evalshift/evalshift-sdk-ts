import { seams } from "./seams.js";
import { slot } from "./state.js";

const warned = slot("warnings", () => new Set<string>());

/** Only SDK-authored labels go to the log. Thrown values can contain payloads or credentials. */
export function debug(message: string): void {
  try {
    seams.logger.debug(`evalshift: ${message}`);
  } catch {
    // A logger failure must never affect the application.
  }
}

export function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  try {
    seams.logger.warning(message);
  } catch {
    // Ignore logging failures without retrying on every capture.
  }
}

export function guard<T>(action: string, fn: () => T): T | null {
  try {
    return fn();
  } catch {
    debug(`${action} failed (swallowed)`);
    return null;
  }
}

export function failOpen(action: string, fn: () => void): void {
  guard(action, fn);
}

export async function guardAsync<T>(action: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    debug(`${action} failed (swallowed)`);
    return null;
  }
}
