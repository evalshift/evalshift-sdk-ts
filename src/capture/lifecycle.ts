import { isPromise } from "node:util/types";
import { failOpen } from "../safety.js";

export type Outcome = { ok: true; value: unknown } | { ok: false; error: unknown };

/** The host runs exactly once, outside any guard that could swallow its exception. */
export function observe<R>(fn: () => R, finish: (result: Outcome) => void): R {
  const success = (value: unknown) =>
    failOpen("complete capture", () => finish({ ok: true, value }));
  const failure = (error: unknown) =>
    failOpen("complete failed capture", () => finish({ ok: false, error }));
  let result: R;
  try {
    result = fn();
  } catch (error) {
    failure(error);
    throw error;
  }
  if (isPromise(result)) {
    failOpen("observe promise", () => {
      Promise.prototype.then.call(result, success, failure);
    });
  } else success(result);
  return result;
}

export function errorData(error: unknown): { message: string; category: string } {
  const category = error instanceof Error ? error.name || "Error" : typeof error;
  return {
    message: (error instanceof Error ? error.message : String(error)) || category,
    category,
  };
}
