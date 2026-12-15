# Capture API

Use Node.js 20 or later. Import from `evalshift-sdk` or use `require("evalshift-sdk")`. Install the Python EvalShift CLI 1.6.0 or later separately to inspect and promote captures. The SDK writes schema 2.1.0 and requires no CLI in the Node process.

## Wrap an agent and its tools

Every agent or session takes a suite name, a redaction choice and the tools offered to the model. `capture.tool` records what the application executed. A model's `requestedToolCalls` records what it asked for, including any requests the application declined.

```ts
import { capture, recordModelCall } from "evalshift-sdk";

const tools = [{ name: "stock", input_schema: { type: "object" } }];
const stock = capture.tool("stock", ({ sku }: { sku: string }) => ({ sku, available: 3 }));
const run = capture.agent({ suite: "inventory", tools, redact: true }, (sku: string) => {
  const request = { name: "stock", arguments: { sku }, call_id: "req1" };
  recordModelCall({
    modelId: "local-stub",
    tools: null,
    input: "Check stock",
    output: "Looking it up",
    requestedToolCalls: [request],
    inputTokens: 2,
    outputTokens: 3,
    costUsd: 0,
    latencyMs: 12,
    generationConfig: { temperature: 0 },
  });
  return stock(request.arguments);
});

run("sku-100");
```

- Supply `tools: []` when none are offered. At a model call, `tools: null` inherits the session's toolset. A non-null override applies to that call only. Invalid definitions leave the fields unset. Use Anthropic, OpenAI or Gemini tool definitions.
- Omitting `requestedToolCalls` leaves the value unknown. An empty array records that there were no requests. Each entry has a name, an arguments object and an optional `call_id`.
- Wrappers preserve the receiver, result and application error. Tool calls outside active sessions run normally. Pass a name for anonymous tools. For named functions, `capture.tool({}, fn)` uses the function name.
- To name positional arguments, use `capture.tool({ name: "stock", arguments: (sku: string) => ({ sku }) }, fn)`. The agent wrapper supports the same mapper.
- A session with a recorded exception still produces a capture unless filtering or a storage or redaction failure prevents it. A failed redactor discards the capture.

## Stream one response

`capture.modelCall` creates one event, even when the callback rejects. Use `addText` for deltas. Set aggregate usage after the stream ends. Setters replace previously recorded valid values. The SDK derives latency from the stream duration.

```ts
import { capture } from "evalshift-sdk";

await capture.agentSession(
  { suite: "chat", tools: [], redact: true, conversationId: "thread-7", turnIndex: 0 },
  async () =>
    capture.modelCall({ modelId: "local-stub", tools: null, input: "Hi" }, async (call) => {
      for await (const delta of ["Hello", "!"]) call.addText(delta);
      call.setUsage({ inputTokens: 1, outputTokens: 2 });
      call.setRequestedToolCalls([]);
      call.setGenerationConfig({ max_tokens: 32 });
    }),
);
```

## Manage a session explicitly

Use `startSession` when work spans more than one callback. A session is active inside `run` and its async children. Await the work before `end`. Repeated calls to `end` are safe. Bind event handlers and async iterator advancement inside `run` if another context emits or consumes them.

```ts
import { capture, recordModelCall } from "evalshift-sdk";

const session = capture.startSession({
  suite: "chat",
  tools: [],
  redact: true,
  conversationId: "thread-7",
  turnIndex: 1,
  agentInput: "Next question",
  codeVersion: "v2",
});
try {
  session.run(() => recordModelCall({ modelId: "local-stub", tools: null, output: "OK" }));
} catch (error) {
  session.end(error);
  throw error;
} finally {
  session.end();
}
```

Use a new session per turn. Set `parentCaptureId` to link a prior capture. A nonnegative integer identifies the turn. Use a stable conversation ID for consistent sampling. Wrapped agents write flat files even when given a static conversation ID.

## Storage and privacy

Set environment values before startup. The SDK checks the capture switch on each invocation. `configure` merges only the options you supply. To return to the default disk sink, pass `sink: null`.

| Variable                   | Default        | Behavior                                                                                                            |
| -------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------- |
| `EVALSHIFT_CAPTURE`        | off            | Set to `1`, `true`, `yes` or `on` to capture.                                                                       |
| `EVALSHIFT_DIR`            | `.evalshift`   | Trusted base directory. An empty string selects the working directory.                                              |
| `EVALSHIFT_CAPTURE_LAYOUT` | `conversation` | Use `flat` for one directory per suite without turn folders.                                                        |
| `EVALSHIFT_DEDUP`          | on             | Suppress repeated input hashes in this process and suite. Set `false` to retain repeats.                            |
| `EVALSHIFT_SAMPLE_RATE`    | all            | Fraction from 0 to 1. Zero captures nothing.                                                                        |
| `EVALSHIFT_MAX_CAPTURES`   | 200            | File cap per suite. Zero disables the cap.                                                                          |
| `EVALSHIFT_CAPTURE_TTL`    | off            | Expiry in seconds based on file modification time.                                                                  |
| `EVALSHIFT_CAPTURE_STORE`  | unset          | Object stores are unavailable. An enabled capture with a configured store raises `SinkConfigurationError` at setup. |

```ts
import { configure, FileSink, flushCaptures } from "evalshift-sdk";

configure({
  sink: new FileSink({ base: ".evalshift", layout: "conversation" }),
  dedup: true,
  sampleRate: 0.25,
  maxCaptures: 500,
  captureTtl: 86400,
  requireModelCall: true,
});
await flushCaptures();
```

`requireModelCall` defaults to false. File writes are synchronous. Each capture is written to a temporary file before rename. Captures live under `captures/<suite>/` and conversation folders use a digest of the conversation ID. A custom sink supplies `write(envelope)`. Supply `suiteDir(envelope)` only if that directory is dedicated to capture retention. Expiry and count limits may delete JSON files in that directory.

`redact: true` applies `defaultRedactor` to payloads including requested arguments. It covers email, bearer credentials and common OpenAI and AWS key formats. A custom `(value: unknown) => unknown` redactor must handle structured values and preserve their expected types. `redact: false` records payloads verbatim. Keep secrets out of suite names, IDs, tool definitions and generation settings. The input hash uses the original input. The tool replay hash uses redacted arguments.

## Test without retaining files

`MemorySink.captures` returns a copy of the list. `MemorySink.flush()` drains it. `flushCaptures(timeoutMs?)` resolves true for synchronous sinks and leaves the list intact. Toolset files can still be written with a memory sink. Use a temporary base for tests.

```ts
import { capture, configure, recordModelCall } from "evalshift-sdk";
import { MemorySink, withCaptureDir } from "evalshift-sdk/testing";

withCaptureDir(() => {
  const sink = new MemorySink();
  configure({ sink });
  capture.agentSession({ suite: "demo", tools: [], redact: true }, () => {
    recordModelCall({ modelId: "local-stub", tools: null, output: "ok" });
  });
  if (sink.captures.length !== 1) throw new Error("Missing capture");
});
```

`withCaptureDir(fn)` enables capture, passes the temporary path to the callback, isolates settings and removes files after completion. `resetConfig()` rereads the environment and clears deduplication. Use `withSeams(changes, fn)` to scope a clock, environment, random source or logger override. See [the design notes](docs/DECISIONS.md) for Python differences.
