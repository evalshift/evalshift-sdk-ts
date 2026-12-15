import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { SCHEMA_VERSION } from "../src/index.js";

it("exports the capture schema version", () => {
  assert.equal(SCHEMA_VERSION, "2.1.0");
});

it("declares no runtime dependency", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf8"));
  assert.match(manifest.version, /^\d+\.\d+\.\d+/);
  assert.deepEqual(manifest.dependencies ?? {}, {});
});
