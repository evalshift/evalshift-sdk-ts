import { conversationDraw, shouldCapture } from "../../src/hygiene/sample.js";
import { runFamily } from "./harness.js";

runFamily("sampling", {
  adapters: {
    conversation_draw: ({ key }) => conversationDraw(String(key)),
    should_capture_key: ({ key, rate }) => shouldCapture(rate as number | null, String(key)),
    should_capture_draw: ({ rate, draw }) =>
      shouldCapture(rate as number | null, null, () => Number(draw)),
  },
});
