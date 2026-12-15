import { slot } from "../state.js";

const seen = slot("seenInputs", () => new Set<string>());
export function isDuplicate(suite: string, hash: string): boolean {
  return seen.has(`${suite}:${hash}`);
}
export function markSeen(suite: string, hash: string): void {
  seen.add(`${suite}:${hash}`);
}
export function resetRegistry(): void {
  seen.clear();
}
