import assert from "node:assert/strict";
import { it } from "node:test";
import { failOpen, guard, guardAsync, warnOnce } from "../src/safety.js";
import { withSeams } from "../src/seams.js";

function boom(): never {
  throw new Error("sensitive content");
}
function logs(fn: () => void) {
  const entries: string[] = [];
  withSeams(
    { logger: { debug: (m) => entries.push(m), warning: (m) => entries.push(`warn ${m}`) } },
    fn,
  );
  return entries;
}

it("swallows SDK errors", () => assert.doesNotThrow(() => failOpen("test", boom)));
it("runs a successful action", () => {
  let ran = false;
  failOpen("test", () => {
    ran = true;
  });
  assert.ok(ran);
});
it("logs the failed action at debug without its payload", () => {
  assert.deepEqual(
    logs(() => failOpen("write sink", boom)),
    ["evalshift: write sink failed (swallowed)"],
  );
});
it("returns the result of a successful computation", () =>
  assert.equal(
    guard("compute", () => 7),
    7,
  ));
it("returns null on failure", () => assert.equal(guard("compute", boom), null));
it("logs guarded failures at debug", () => {
  assert.deepEqual(
    logs(() => guard("build capture", boom)),
    ["evalshift: build capture failed (swallowed)"],
  );
});
it("warns once per key", () => {
  assert.deepEqual(
    logs(() => {
      warnOnce("key", "one");
      warnOnce("key", "two");
      warnOnce("other", "three");
    }),
    ["warn one", "warn three"],
  );
});
it("protects the caller from logging failures and rejected promises", async () => {
  await withSeams({ logger: { debug: boom, warning: boom } }, async () => {
    warnOnce("broken-logger", "test");
    assert.equal(guard("test", boom), null);
    assert.equal(await guardAsync("test", async () => boom()), null);
    assert.equal(await guardAsync("test", async () => 42), 42);
  });
});
