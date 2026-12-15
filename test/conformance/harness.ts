/**
 * Runs one family of the vendored conformance export against this SDK.
 *
 * A test file calls `runFamily(name, { adapters, nonPortable })`. `adapters` has one function per
 * name in the family's `functions`: it takes the decoded `args` and returns this SDK's result.
 * `nonPortable` has one function per `portable: false` case: it asserts the behaviour this SDK
 * chose instead (design D11). Both maps must be complete and hold nothing extra.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { assertMatches, decode } from "./js-json.js";

export type Args = Record<string, unknown>;
export type Adapter = (args: Args) => unknown;

interface Case {
  readonly id: string;
  readonly fn: string;
  readonly args: Record<string, unknown>;
  readonly expect?: unknown;
  readonly raises?: string;
  readonly message?: string;
  readonly portable?: boolean;
  readonly note?: string;
}

interface Family {
  readonly family: string;
  readonly encoding: string;
  readonly messages: "exact" | "reference";
  readonly ordered: boolean;
  readonly functions: Record<string, string>;
  readonly cases: readonly Case[];
}

/** The vendored export. Tests run from the repository root. */
export const CONFORMANCE_DIR = join(process.cwd(), "conformance");

export function loadFamily(name: string): Family {
  const family = JSON.parse(
    readFileSync(join(CONFORMANCE_DIR, "fixtures", `${name}.json`), "utf8"),
  ) as Family;
  assert.equal(family.encoding, "js_json/1", `${name}: unknown encoding`);
  return family;
}

export interface FamilyOptions {
  readonly adapters: Record<string, Adapter>;
  readonly nonPortable?: Record<string, (args: Args) => void | Promise<void>>;
}

export function runFamily(name: string, options: FamilyOptions): void {
  const family = loadFamily(name);
  const nonPortable = options.nonPortable ?? {};

  describe(`conformance: ${name}`, () => {
    it("has one adapter per exported function", () => {
      assert.deepEqual(Object.keys(options.adapters).sort(), Object.keys(family.functions).sort());
    });

    it("pins this SDK's behaviour for every non-portable case", () => {
      const marked = family.cases.filter((c) => c.portable === false).map((c) => c.id);
      assert.deepEqual(Object.keys(nonPortable).sort(), marked.sort());
    });

    for (const c of family.cases) {
      it(`${c.fn} / ${c.id}`, async () => {
        const args = decode(c.args) as Args;
        if (c.portable === false) {
          const pin = nonPortable[c.id];
          assert.ok(pin, `no entry in nonPortable for ${c.id}: ${c.note ?? ""}`);
          await pin(args);
          return;
        }
        const adapter = options.adapters[c.fn];
        assert.ok(adapter, `no adapter for ${c.fn}`);
        if (c.raises !== undefined) {
          const check = family.messages === "exact" ? { message: c.message as string } : undefined;
          await (check
            ? assert.rejects(async () => adapter(args), check)
            : assert.rejects(async () => adapter(args)));
          return;
        }
        assertMatches(await adapter(args), c.expect, family.ordered);
      });
    }
  });
}
