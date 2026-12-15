import { isoTimestamp, latencyMs } from "../../src/trace/timestamps.js";
import { runFamily } from "./harness.js";

runFamily("timestamps", {
  adapters: {
    iso_timestamp: ({ ts }) => isoTimestamp(Number(ts)),
    model_call_latency_ms: ({ start_ts, end_ts }) => latencyMs(Number(start_ts), Number(end_ts)),
  },
});
