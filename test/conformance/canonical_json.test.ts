import { canonicalJson } from "../../src/json/canonical.js";
import { canonicalHash } from "../../src/json/hash.js";
import { runFamily } from "./harness.js";

runFamily("canonical_json", {
  adapters: {
    canonical_json_text: ({ json_text }) => canonicalJson(JSON.parse(json_text as string)),
    canonical_hash_text: ({ json_text }) => canonicalHash(JSON.parse(json_text as string)),
  },
});
