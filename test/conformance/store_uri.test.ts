import { hasUnsafeSegment, parseStoreUri, STORE_URI_FORMS } from "../../src/stores/uri.js";
import { runFamily } from "./harness.js";

runFamily("store_uri", {
  adapters: {
    parse: ({ uri }) => parseStoreUri(uri as string),
    has_unsafe_segment: ({ path }) => hasUnsafeSegment(path as string),
    store_uri_forms: () => STORE_URI_FORMS,
  },
});
