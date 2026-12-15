import { safeSegment } from "../../src/sinks/layout.js";
import { runFamily } from "./harness.js";

runFamily("suite_segments", {
  adapters: { safe_segment: ({ name }) => safeSegment(String(name)) },
});
