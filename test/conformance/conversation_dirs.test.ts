import assert from "node:assert/strict";
import { withSeams } from "../../src/seams.js";
import {
  type CaptureLayout,
  captureRelpath,
  conversationDir,
  isConversationDir,
  resolveLayout,
  writingFlat,
} from "../../src/sinks/layout.js";
import { type Args, runFamily } from "./harness.js";

const layout = ({ env, explicit }: Args) =>
  withSeams(
    { env: () => ({ EVALSHIFT_CAPTURE_LAYOUT: typeof env === "string" ? env : undefined }) },
    () => resolveLayout(explicit as CaptureLayout | null),
  );
runFamily("conversation_dirs", {
  adapters: {
    conversation_dir: ({ conversation_id }) => conversationDir(String(conversation_id)),
    is_conversation_dir: ({ name }) => isConversationDir(String(name)),
    resolve_layout_env: layout,
    resolve_layout_in_decorator: (args) => writingFlat(() => layout(args)),
    relpath: ({ suite, capture_id, conversation_id, layout }) =>
      captureRelpath(
        {
          suite: String(suite),
          capture_id: String(capture_id),
          conversation_id: conversation_id as string | null,
        },
        layout as CaptureLayout,
      ),
  },
  nonPortable: {
    dir_true: ({ conversation_id }) =>
      assert.equal(conversationDir(String(conversation_id)), conversationDir("true")),
  },
});
