import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as sdk from "evalshift-sdk";
import * as testing from "evalshift-sdk/testing";

const require = createRequire(import.meta.url);
const expected = [
  "capture",
  "recordModelCall",
  "configure",
  "flushCaptures",
  "FileSink",
  "MemorySink",
  "defaultRedactor",
  "SinkConfigurationError",
  "SCHEMA_VERSION",
].sort();
const helpers = ["MemorySink", "resetConfig", "withSeams", "withCaptureDir"].sort();
for (const entry of [sdk, require("evalshift-sdk")])
  assert.deepEqual(Object.keys(entry).sort(), expected);
for (const entry of [testing, require("evalshift-sdk/testing")])
  assert.deepEqual(Object.keys(entry).sort(), helpers);
assert.equal(testing.MemorySink, sdk.MemorySink);
console.log("ESM and CommonJS exports match the public API");
