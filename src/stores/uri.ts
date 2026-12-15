import { isIPv6 } from "node:net";
import { strip } from "../text.js";

const azureForm = "az://<account>/<container>/<prefix>";
export const STORE_URI_FORMS = `s3://<bucket>/<prefix>, gs://<bucket>/<prefix>, ${azureForm}`;
export interface StoreUri {
  scheme: "s3" | "gs" | "az";
  bucket: string;
  container: string | null;
  prefix: string;
}

export function hasUnsafeSegment(path: string): boolean {
  return path.split("/").some((part) => part === "" || part === "." || part === "..");
}

function invalid(reason: string): never {
  throw new Error(`${reason}; accepted forms: ${STORE_URI_FORMS}`);
}

function checkBucket(bucket: string): void {
  // Reject malformed bracketed hosts and characters that normalize to URL delimiters.
  const reason = "store URI names an invalid bucket or account";
  if (bucket.includes("[") || bucket.includes("]")) {
    const host = /^\[([^\]]+)\](?::.*)?$/.exec(bucket)?.[1];
    if (!host || (!isIPv6(host) && !/^v[a-fA-F0-9]+\..+$/u.test(host))) invalid(reason);
  }
  const normalized = bucket.replaceAll(":", "").normalize("NFKC");
  if (/[/?#@:]/u.test(normalized)) invalid(reason);
}

/** Match urllib.parse.urlsplit. A WHATWG URL would rewrite dot segments, escapes and spaces. */
export function parseStoreUri(uri: string): StoreUri {
  if (uri.includes("@"))
    throw new Error(
      "credentials are not accepted in a store URI; use the provider's credential chain",
    );
  if (uri.includes("?"))
    throw new Error(
      "query parameters are not accepted in a store URI; use the provider's credential chain",
    );
  const text =
    strip(uri)
      // biome-ignore lint/suspicious/noControlCharactersInRegex: urlsplit strips leading C0 controls.
      .replace(/^[\u0000-\u0020]+/u, "")
      .replace(/[\r\n\t]/gu, "")
      .split("#", 1)[0] ?? "";
  const schemeMatch = /^([A-Za-z][A-Za-z0-9+.-]*):/u.exec(text);
  const scheme = schemeMatch?.[1]?.toLowerCase();
  const rest = text.slice(schemeMatch?.[0].length ?? 0);
  const authority = rest.startsWith("//") ? rest.slice(2) : "";
  const slash = authority.indexOf("/");
  const bucket = slash < 0 ? authority : authority.slice(0, slash);
  checkBucket(bucket);
  if (!scheme) invalid("store URI has no scheme");
  if (scheme !== "s3" && scheme !== "gs" && scheme !== "az")
    invalid(`unsupported store URI scheme '${scheme}'`);
  if (!bucket) invalid("store URI names no bucket");
  const path = authority.slice(bucket.length).replace(/^\/+|\/+$/gu, "");
  if (scheme !== "az") return { scheme, bucket, container: null, prefix: path };
  if (!path) throw new Error(`Azure store URI names no container; expected ${azureForm}`);
  if (hasUnsafeSegment(path))
    throw new Error(
      `Azure store URI has an empty, '.' or '..' segment in its container or prefix, which the Azure client would resolve to another place; expected ${azureForm}`,
    );
  const boundary = path.indexOf("/");
  return {
    scheme,
    bucket,
    container: boundary < 0 ? path : path.slice(0, boundary),
    prefix: boundary < 0 ? "" : path.slice(boundary + 1),
  };
}
