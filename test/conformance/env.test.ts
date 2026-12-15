import assert from "node:assert/strict";
import {
  captureTtl,
  currentConfig,
  ENV,
  envBool,
  envOptionalFloat,
  envOptionalInt,
  gateOn,
  resetConfig,
} from "../../src/config.js";
import { withSeams } from "../../src/seams.js";
import { resolveBase } from "../../src/sinks/paths.js";
import { runFamily } from "./harness.js";

runFamily("env", {
  adapters: {
    env_names: () => ENV,
    config_defaults: () =>
      withSeams({ env: () => ({}) }, () => {
        resetConfig();
        const c = currentConfig();
        return {
          sample_rate: c.sampleRate,
          dedup: c.dedup,
          max_captures: c.maxCaptures,
          capture_ttl: c.captureTtl,
          require_model_call: c.requireModelCall,
          base: resolveBase(),
        };
      }),
    capture_gate: ({ raw }) =>
      withSeams(
        { env: () => ({ [ENV.capture]: typeof raw === "string" ? raw : undefined }) },
        gateOn,
      ),
    env_bool: ({ raw, default: d }) => envBool(raw as string | null, d as boolean),
    env_optional_int: ({ raw, default: d }) =>
      envOptionalInt(raw as string | null, d as number | null),
    env_optional_float: ({ raw, default: d }) =>
      envOptionalFloat(raw as string | null, d as number | null),
    capture_ttl: ({ raw }) => captureTtl(raw as string | null),
    base_dir: ({ base, env_dir }) =>
      withSeams(
        { env: () => ({ [ENV.dir]: typeof env_dir === "string" ? env_dir : undefined }) },
        () => resolveBase(base as string | null).replaceAll("\\", "/"),
      ),
  },
  nonPortable: {
    int_above_the_safe_range: ({ raw }) => {
      const result = envOptionalInt(raw as string, null);
      assert.ok(result !== null && result > Number.MAX_SAFE_INTEGER);
      assert.equal(result, Number(raw));
    },
  },
});
