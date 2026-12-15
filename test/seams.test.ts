import assert from "node:assert/strict";
import { it } from "node:test";
import { seams, withSeams } from "../src/seams.js";

it("provides an epoch clock with monotonic reads", () => {
  let prev = seams.now();
  assert.ok(Math.abs(Date.now() / 1000 - prev) < 1);
  for (let i = 0; i < 10000; i++) {
    const t = seams.now();
    assert.ok(t >= prev);
    prev = t;
  }
  assert.match(seams.randomHex(8), /^[a-f0-9]{16}$/);
});

it("isolates concurrent overrides and restores after throws and rejections", async () => {
  const original = seams.env();
  await Promise.all(
    ["a", "b"].map((key) =>
      withSeams({ env: () => ({ key }) }, async () => {
        assert.throws(() =>
          withSeams({ env: () => ({}) }, () => {
            throw new Error();
          }),
        );
        assert.equal(seams.env().key, key);
        await assert.rejects(
          withSeams({ env: () => ({}) }, async () => {
            await Promise.resolve();
            assert.deepEqual(seams.env(), {});
            throw new Error();
          }),
        );
        assert.equal(seams.env().key, key);
      }),
    ),
  );
  assert.equal(seams.env(), original);
});
