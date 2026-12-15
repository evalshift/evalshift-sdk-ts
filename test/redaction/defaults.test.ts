import assert from "node:assert/strict";
import { it } from "node:test";
import { defaultRedactor as mask } from "../../src/redaction/defaults.js";
import { resolveRedactor } from "../../src/redaction/resolve.js";

it("masks complete bearer tokens without changing surrounding punctuation", () => {
  assert.equal(
    mask("(Bearer a/b+c~D==), Bearer abc/def==."),
    "(Bearer [REDACTED_KEY]), Bearer [REDACTED_KEY].",
  );
  assert.equal(mask("βBearer token"), "βBearer token");
});
it("copies nested values without masking keys or mutating the source", () => {
  const value = Object.freeze({
    ["__proto__"]: ["x@example.org"],
    "x@example.org": "y@example.org",
  });
  const result = mask(value);
  assert.deepEqual(result, {
    ["__proto__"]: ["[REDACTED_EMAIL]"],
    "x@example.org": "[REDACTED_EMAIL]",
  });
  assert.deepEqual(mask(result), result);
  assert.deepEqual(Object.getOwnPropertyDescriptor(value, "__proto__")?.value, ["x@example.org"]);
});
it("requires a boolean or function and never echoes a bad setting", () => {
  const custom = () => null;
  assert.equal(resolveRedactor(custom), custom);
  assert.equal(resolveRedactor(true), mask);
  assert.equal(resolveRedactor(false), null);
  for (const value of [undefined, null, 0, 1, "secret", { toString: () => "secret" }]) {
    assert.throws(
      () => resolveRedactor(value),
      (e) =>
        e instanceof TypeError &&
        e.message.includes("redact is required") &&
        !e.message.includes("secret"),
    );
  }
});
