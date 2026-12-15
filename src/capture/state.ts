import { AsyncLocalStorage } from "node:async_hooks";
import { slot } from "../state.js";
import type { SpanTree } from "./span.js";
import type { NormalizedTool } from "./toolset.js";

export interface Toolset {
  tools: readonly NormalizedTool[];
  fingerprint: string;
}
interface Context {
  tree: SpanTree;
  parent: string | null;
  toolset: Toolset | null;
}
const context = slot("context", () => new AsyncLocalStorage<Context>());
export function currentTree(): SpanTree | null {
  const tree = context.getStore()?.tree;
  return tree && !tree.ended ? tree : null;
}
export function currentParent(): string | null {
  return currentTree() ? (context.getStore()?.parent ?? null) : null;
}
export function currentToolset(): Toolset | null {
  return currentTree() ? (context.getStore()?.toolset ?? null) : null;
}

export function useTree<T>(tree: SpanTree, fn: () => T, toolset: Toolset | null = null): T {
  return context.run({ tree, parent: null, toolset }, fn);
}
function withContext<T>(changes: Partial<Context>, fn: () => T): T {
  const active = context.getStore();
  return active ? context.run({ ...active, ...changes }, fn) : fn();
}
export function useParent<T>(parent: string | null, fn: () => T): T {
  return withContext({ parent }, fn);
}
export function useToolset<T>(toolset: Toolset | null, fn: () => T): T {
  return withContext({ toolset }, fn);
}
