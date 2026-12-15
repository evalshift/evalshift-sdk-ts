// Run npm run build, then EVALSHIFT_CAPTURE=1 node examples/support.mjs.
import { capture, recordModelCall } from "evalshift-sdk";

const tools = [
  {
    name: "lookup_order",
    description: "Get order status by ID",
    input_schema: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"],
    },
  },
];
const lookup = capture.tool("lookup_order", ({ order_id }) => ({
  id: order_id,
  status: "shipped",
}));

// A deterministic stand-in for a provider response. No key or external calls required.
function provider() {
  return { name: "lookup_order", arguments: { order_id: "12345" }, call_id: "request_1" };
}
const support = capture.agent({ suite: "support", tools, redact: true }, (question) => {
  const request = provider();
  recordModelCall({
    modelId: "gemini-2.5-flash",
    tools: null,
    input: question,
    output: "Checking your order",
    requestedToolCalls: [request],
  });
  const order = lookup(request.arguments);
  return `Order ${order.id} is ${order.status}.`;
});

console.log(support("Where is order 12345?"));
