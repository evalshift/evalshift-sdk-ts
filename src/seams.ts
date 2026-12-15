import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { debuglog } from "node:util";
import { slot } from "./state.js";

export interface Logger {
  warning(message: string): void;
  debug(message: string): void;
}

export interface Seams {
  env(): Readonly<Record<string, string | undefined>>;
  now(): number;
  random(): number;
  randomHex(bytes: number): string;
  logger: Logger;
}

const overrides = slot("seamOverrides", () => new AsyncLocalStorage<Seams>());
const defaults: Seams = {
  env: () => process.env,
  now: () => (performance.timeOrigin + performance.now()) / 1000,
  random: Math.random,
  randomHex: (bytes) => randomBytes(bytes).toString("hex"),
  logger: {
    warning: (message) => console.warn(`evalshift: ${message}`),
    debug: debuglog("evalshift"),
  },
};

function current(): Seams {
  return overrides.getStore() ?? defaults;
}

export const seams = slot<Seams>("seams", () => ({
  env: () => current().env(),
  now: () => current().now(),
  random: () => current().random(),
  randomHex: (bytes) => current().randomHex(bytes),
  get logger() {
    return current().logger;
  },
}));

/** Scope test overrides to this callback and its async children, including nested tests. */
export function withSeams<T>(changes: Partial<Seams>, fn: () => T): T {
  return overrides.run({ ...current(), ...changes }, fn);
}
