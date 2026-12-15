import assert from "node:assert/strict";
import { it } from "node:test";
import { fingerprintTools, normalizeTools } from "../../src/capture/toolset.js";

const t = { name: "t", description: "", input_schema: {} };
it("supports mixed tools, expands Gemini declarations and ignores Gemini strict", () => {
  const gemini = {
    functionDeclarations: [
      { name: "g", strict: true },
      { name: "h", parameters: false },
    ],
  };
  assert.deepEqual(normalizeTools([t, gemini, { function_declarations: [] }]), [
    t,
    { ...t, name: "g" },
    { ...t, name: "h", input_schema: false },
  ]);
  assert.deepEqual(normalizeTools({ functionDeclarations: [] }), []);
  for (const entry of [
    { functionDeclarations: 1 },
    { functionDeclarations: [{ name: "t" }, {}] },
    Buffer.alloc(0),
    {
      get name() {
        throw new Error();
      },
    },
  ])
    assert.equal(normalizeTools([t, entry]), null);
});
it("keeps all keys in OpenAI legacy, Responses, and nested parameter schemas", () => {
  const parameters = { custom: [{ x: 1 }] };
  const source = { name: "t", parameters, strict: true };
  const result = normalizeTools([
    source,
    { type: "function", ...source },
    { type: "function", function: source },
  ]);
  parameters.custom.push({ x: 2 });
  assert.deepEqual(
    result,
    Array(3).fill({ ...t, input_schema: { custom: [{ x: 1 }] }, strict: true }),
  );
  for (const val of [0, false, "", []])
    assert.deepEqual(
      normalizeTools({ type: "function", function: { name: "t", parameters: val } }),
      [{ ...t, input_schema: val }],
    );
});
it("snapshots nested dicts, arrays and Gemini parameters", () => {
  const inner = { n: 1 };
  const array = [inner];
  const result = normalizeTools([
    { ...t, input_schema: { inner } },
    { ...t, input_schema: array },
    { functionDeclarations: [{ name: "t", parameters: { array } }] },
  ]);
  inner.n = 2;
  assert.deepEqual(result, [
    { ...t, input_schema: { inner: { n: 1 } } },
    { ...t, input_schema: [{ n: 1 }] },
    { ...t, input_schema: { array: [{ n: 1 }] } },
  ]);
});
it("fingerprints are deterministic, order independent, and sensitive to strict", () => {
  const other = { ...t, name: "z" };
  const a = fingerprintTools([t, other]);
  assert.match(a, /^sha256:[0-9a-f]{64}$/);
  assert.equal(a, fingerprintTools([other, t]));
  assert.equal(a, fingerprintTools([t, other]));
  assert.notEqual(a, fingerprintTools([t]));
  assert.notEqual(a, fingerprintTools([{ ...t, strict: true }, other]));
  assert.deepEqual(
    normalizeTools([
      { ...t, strict: false },
      { ...t, strict: [] },
    ]),
    [t, t],
  );
  assert.equal(a, fingerprintTools(normalizeTools([{ ...t, strict: false }, other]) ?? []));
});
