import assert from "node:assert/strict";
import { it } from "node:test";
import { resolveIdentity } from "../../src/capture/identity.js";
import { withSeams } from "../../src/seams.js";

it("keeps null and empty ids distinct and uses JS conversion for nonstrings", () => {
  assert.deepEqual(resolveIdentity({}), {
    conversation_id: null,
    turn_index: null,
    parent_capture_id: null,
  });
  assert.deepEqual(resolveIdentity({ conversationId: true, parentCaptureId: 45, turnIndex: 0 }), {
    conversation_id: "true",
    turn_index: 0,
    parent_capture_id: "45",
  });
  assert.equal(resolveIdentity({ conversationId: "" }).conversation_id, "");
  assert.equal(
    resolveIdentity({
      parentCaptureId: {
        toString() {
          throw new Error();
        },
      },
    }).parent_capture_id,
    null,
  );
});
it("only accepts nonnegative safe integer turns and logs invalid indices", () => {
  const messages: string[] = [];
  withSeams({ logger: { debug: (m) => messages.push(m), warning: assert.fail } }, () => {
    for (const turnIndex of [-1, 1.5, NaN, Infinity, "1", Number.MAX_SAFE_INTEGER + 1]) {
      assert.equal(resolveIdentity({ turnIndex }).turn_index, null);
    }
    assert.equal(
      resolveIdentity({ turnIndex: Number.MAX_SAFE_INTEGER }).turn_index,
      Number.MAX_SAFE_INTEGER,
    );
  });
  assert.equal(messages.length, 6);
});
