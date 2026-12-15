import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { SCHEMA_VERSION } from "../../src/index.js";
import { CONFORMANCE_DIR } from "./harness.js";

const manifest = JSON.parse(readFileSync(join(CONFORMANCE_DIR, "manifest.json"), "utf8"));

it("writes the capture schema the vendored export describes", () => {
  assert.equal(SCHEMA_VERSION, manifest.schema_version);
});

it("reads the encoding the vendored export uses", () => {
  assert.equal(manifest.encoding, "js_json/1");
});
