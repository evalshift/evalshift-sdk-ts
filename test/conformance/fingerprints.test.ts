import { fingerprintTools } from "../../src/capture/toolset.js";
import { runFamily } from "./harness.js";

runFamily("fingerprints", {
  adapters: {
    fingerprint_tools_text: ({ tools_json }) => fingerprintTools(JSON.parse(tools_json as string)),
  },
});
