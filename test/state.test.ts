import assert from "node:assert/strict";
import { it } from "node:test";
import { slot } from "../src/state.js";

it("shares slots between separately loaded copies and initializes once", async () => {
  const other: typeof import("../src/state.js") = await import(
    new URL("../src/state.js?copy=2", import.meta.url).href
  );
  assert.notEqual(slot, other.slot);
  for (const name of ["test-slot", "__proto__", "constructor"]) {
    const value = slot(name, () => ({}));
    assert.equal(
      other.slot(name, () => assert.fail()),
      value,
    );
  }
  slot("test-undefined", () => undefined);
  assert.equal(
    other.slot("test-undefined", () => assert.fail()),
    undefined,
  );
});
