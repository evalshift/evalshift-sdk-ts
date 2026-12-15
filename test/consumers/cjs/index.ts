import sdk = require("evalshift-sdk");
import testing = require("evalshift-sdk/testing");

testing.withCaptureDir(() => {
  const sink = new sdk.MemorySink();
  sdk.configure({ sink });
  const run = sdk.capture.agent(
    { suite: "cjs", tools: [], redact: false, arguments: (x) => ({ x }) },
    function (this: { n: number }, x: number) {
      return sdk.capture.modelCall({ modelId: "provider", tools: null }, (r) => {
        r.addText("done");
        return this.n + x;
      });
    },
  );
  const result: number = run.call({ n: 2 }, 4);
  const event = sink.captures[0]?.trace.events[0];
  if (result !== 6 || event?.type !== "model_call" || event.output !== "done")
    throw new Error("CommonJS capture failed");
});
