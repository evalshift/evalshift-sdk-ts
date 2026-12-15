import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { capture, configure, FileSink, MemorySink } from "evalshift-sdk";
import { withCaptureDir, withSeams } from "evalshift-sdk/testing";

// Measure the same wrapped invocation, including the gate and context setup, in each mode.
function measure(mode, count) {
  return withCaptureDir((base) => {
    const memory = new MemorySink();
    const disk = mode === "file";
    const sink = disk ? new FileSink({ base }) : memory;
    configure({ sink, dedup: false, maxCaptures: null, captureTtl: null });
    const env = { EVALSHIFT_CAPTURE: mode === "off" ? "0" : "1", EVALSHIFT_DIR: base };
    return withSeams({ env: () => env }, () => {
      const run = capture.agent({ suite: "bench", tools: [], redact: false }, (n) => n + 1);
      const samples = [];
      let total = 0;
      for (let batch = 0; batch < 11; batch++) {
        const start = performance.now();
        for (let i = 0; i < count; i++) total += run(i);
        const micros = ((performance.now() - start) * 1000) / count;
        if (batch >= 2) samples.push(micros);
        if (!disk) assert.equal(memory.flush().length, mode === "off" ? 0 : count);
      }
      assert.equal(total, (11 * count * (count + 1)) / 2);
      if (disk) assert.equal(readdirSync(join(base, "captures", "bench")).length, 11 * count);
      samples.sort((a, b) => a - b);
      return samples[Math.floor(samples.length / 2)];
    });
  });
}

const medians = {
  off: measure("off", 100000),
  memory: measure("memory", 1500),
  file: measure("file", 100),
};
const [flag, path] = process.argv.slice(2);
if (flag === "--save") writeFileSync(path, JSON.stringify(medians));
const baseline = flag === "--baseline" ? JSON.parse(readFileSync(path, "utf8")) : null;
for (const [mode, us] of Object.entries(medians)) {
  const limit = baseline ? 2 * baseline[mode] : null;
  console.log(
    `${mode} ${us.toFixed(3)} µs/call${limit === null ? "" : ` (budget ${limit.toFixed(3)})`}`,
  );
  if (limit !== null && !(us <= limit)) process.exitCode = 1;
}
