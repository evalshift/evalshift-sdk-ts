# EvalShift SDK for TypeScript

Record the model calls and tools your agent uses. The [EvalShift CLI](https://github.com/evalshift/evalshift-cli) reads the files and can promote a capture into a test case for comparing models.

The SDK runs in Node.js 20 or later, supports ESM and CommonJS, and has no runtime dependencies. The Python CLI runs separately and requires EvalShift 1.6.0 or later.

## Try it locally

This is a prerelease under development. From a checkout, build the SDK and run the offline example. The example uses a fixed provider response and requires no API key.

```sh
npm ci
npm run build
EVALSHIFT_CAPTURE=1 node examples/support.mjs
evalshift capture list support
```

To use this checkout in another project, run `npm pack` after building and install the resulting tarball there with `npm install /path/to/evalshift-sdk-<version>.tgz`.

## Record a turn

Capture is off by default. Set `EVALSHIFT_CAPTURE=1` before starting the process. Wrap the agent once and record each model response inside the wrapper.

```ts
import { capture, recordModelCall } from "evalshift-sdk";

const answer = capture.agent(
  { suite: "support", redact: true, tools: [] },
  async (question: string) => {
    const reply = "Returns are accepted for 30 days.";
    recordModelCall({
      modelId: "local-stub",
      tools: null,
      input: question,
      output: reply,
    });
    return reply;
  },
);

console.log(await answer("How long do I have to return an order?"));
```

Look in `.evalshift/captures/support/` for the JSON capture. The SDK writes tool definitions to `.evalshift/toolsets/`. Keep both directories together. Object stores are unavailable in this prerelease.

Choose redaction explicitly. `true` masks common API keys, bearer tokens and email addresses in payloads. Use a custom redactor for domain-specific secrets. Tool definitions and generation settings are stored without masking.

See the [API guide](https://github.com/evalshift/evalshift-sdk-ts/blob/main/DOCS.md) for streaming, conversation sessions, storage and testing. The [design decisions](https://github.com/evalshift/evalshift-sdk-ts/blob/main/docs/DECISIONS.md) explain differences from the [Python SDK](https://github.com/evalshift/evalshift-sdk).

## Development

- `npm run check` checks types, packaging, samples, fixtures and tests.
- `npm run check:parity` compares generated inputs with Python. Set `FC_SEED` and `FC_RUNS` to reproduce a run.
- `npm run check:cli` lists, promotes and compares the sample capture with a stubbed model client. Both Python checks use uv and Python 3.11–3.13.
- `npm run benchmark` reports median wrapped-call time with capture off, in memory and on disk.

[MIT license](https://github.com/evalshift/evalshift-sdk-ts/blob/main/LICENSE)
