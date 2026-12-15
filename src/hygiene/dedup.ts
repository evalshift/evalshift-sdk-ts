import { AsyncLocalStorage } from "node:async_hooks";
import { slot } from "../state.js";

const overrides = slot("dedupOverrides", () => new AsyncLocalStorage<Set<string>>());
const globalInputs = slot("seenInputs", () => new Set<string>());
function seen() {
  return overrides.getStore() ?? globalInputs;
}
export function withFreshRegistry<T>(fn: () => T): T {
  return overrides.run(new Set<string>(), fn);
}
export function isDuplicate(suite: string, hash: string): boolean {
  return seen().has(`${suite}:${hash}`);
}
export function markSeen(suite: string, hash: string): void {
  seen().add(`${suite}:${hash}`);
}
export function resetRegistry(): void {
  seen().clear();
}
