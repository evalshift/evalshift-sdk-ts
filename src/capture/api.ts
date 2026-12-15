import {
  activeSink,
  currentConfig,
  isCaptureEnabled,
  requireSinkReady,
  shouldCaptureNow,
} from "../config.js";
import type { JsonValue } from "../json/canonical.js";
import type { Redactor, RedactSetting } from "../redaction/base.js";
import { resolveRedactor } from "../redaction/resolve.js";
import { failOpen, guard } from "../safety.js";
import { seams } from "../seams.js";
import { writingFlat } from "../sinks/layout.js";
import { buildCapture } from "../trace/serialize.js";
import { bindArguments, snapshot } from "./arguments.js";
import { resolveIdentity } from "./identity.js";
import { errorData, type Outcome, observe } from "./lifecycle.js";
import { modelCall } from "./model.js";
import { SpanTree } from "./span.js";
import { useTree } from "./state.js";
import { tool } from "./tool.js";
import { resolveToolset } from "./toolset.js";

export interface AgentOptions<A extends unknown[] = unknown[]> {
  suite: string;
  redact: RedactSetting;
  tools: unknown;
  codeVersion?: string;
  conversationId?: string;
  turnIndex?: number;
  parentCaptureId?: string;
  arguments?: (...args: A) => Record<string, unknown>;
}
export interface SessionOptions extends Omit<AgentOptions, "arguments"> {
  agentInput?: unknown;
}
export interface Session {
  run<T>(fn: () => T): T;
  end(error?: unknown): void;
}

function prepare(options: SessionOptions): Redactor | null {
  const redact = resolveRedactor(options.redact);
  requireSinkReady();
  return redact;
}

function begin(
  options: SessionOptions,
  redact: Redactor | null,
  flat: boolean,
  input: () => JsonValue,
) {
  return guard("start session", () => {
    if (!isCaptureEnabled()) return null;
    const identity = resolveIdentity(options);
    if (!shouldCaptureNow(flat ? null : identity.conversation_id)) return null;
    const tree = new SpanTree();
    const tools = resolveToolset(options.tools);
    const build = {
      ...identity,
      suite: options.suite,
      codeVersion: options.codeVersion,
      agentInput: input(),
      redact,
      captureId: `cap_${seams.randomHex(16)}`,
    };
    function finish(outcome: Outcome) {
      if (tree.ended) return;
      tree.ended = true;
      if (!outcome.ok)
        failOpen("record error", () => {
          const now = seams.now();
          tree.close(
            tree.open("error", `err_${seams.randomHex(16)}`, now, errorData(outcome.error)),
            now,
          );
        });
      failOpen("persist capture", () => {
        if (currentConfig().requireModelCall && !tree.isPersistable()) return;
        const envelope = buildCapture(tree, build);
        const write = () => activeSink().write(envelope);
        if (flat) writingFlat(write);
        else write();
      });
    }
    return {
      run: <T>(fn: () => T) => useTree(tree, fn, tools),
      finish,
      end(error?: unknown) {
        finish(error === undefined ? { ok: true, value: undefined } : { ok: false, error });
      },
    };
  });
}

function agent<This, A extends unknown[], R>(
  options: AgentOptions<NoInfer<A>>,
  fn: (this: This, ...args: A) => R,
): (this: This, ...args: A) => R {
  const redact = prepare(options);
  return function (this: This, ...args: A): R {
    const session = begin(options, redact, true, () => bindArguments<A>(args, options.arguments));
    if (!session) return fn.apply(this, args);
    return session.run(() => observe(() => fn.apply(this, args), session.finish));
  };
}
function agentSession<T>(options: SessionOptions, fn: () => T): T {
  const session = begin(options, prepare(options), false, () => snapshot(options.agentInput));
  return session ? session.run(() => observe(fn, session.finish)) : fn();
}
function startSession(options: SessionOptions): Session {
  const session = begin(options, prepare(options), false, () => snapshot(options.agentInput));
  return session ? { run: session.run, end: session.end } : { run: (fn) => fn(), end() {} };
}

export const capture = { modelCall, tool, agent, agentSession, startSession };
