const key = Symbol.for("evalshift-sdk.state.v1");
const scope: typeof globalThis & { [key]?: Record<string, unknown> } = globalThis;
const state: Record<string, unknown> = scope[key] ?? Object.create(null);
scope[key] = state;

/** ESM, CommonJS and duplicate installs must see the same process state. */
export function slot<T>(name: string, create: () => T): T {
  if (!Object.hasOwn(state, name)) state[name] = create();
  return state[name] as T;
}
