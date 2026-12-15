import { capture, configure, flushCaptures, recordModelCall, type Session } from "evalshift-sdk";
import { MemorySink, withCaptureDir } from "evalshift-sdk/testing";

await withCaptureDir(async () => {
  const sink = new MemorySink();
  configure({ sink });
  const session: Session = capture.startSession({ suite: "esm", tools: [], redact: true });
  await session.run(async () =>
    recordModelCall({ modelId: "provider", tools: null, output: "done" }),
  );
  session.end();
  if (
    !(await flushCaptures()) ||
    sink.captures.length !== 1 ||
    sink.captures[0]?.trace.events[0]?.type !== "model_call"
  )
    throw new Error("ESM capture failed");
});
