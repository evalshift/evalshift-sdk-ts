import assert from "node:assert/strict";
import { it } from "node:test";
import {
  currentConfig,
  envOptionalFloat,
  envOptionalInt,
  isCaptureEnabled,
  requireSinkReady,
  resetConfig,
} from "../src/config.js";
import { configure, SinkConfigurationError } from "../src/index.js";
import { withSeams } from "../src/seams.js";
import { resolveBase } from "../src/sinks/paths.js";
import { parseStoreUri } from "../src/stores/uri.js";

function configured(env: Record<string, string>, fn: () => void) {
  const logs: string[] = [];
  withSeams(
    { env: () => env, logger: { debug: assert.fail, warning: (m) => logs.push(m) } },
    () => {
      resetConfig();
      try {
        fn();
      } finally {
        withSeams({ env: () => ({}) }, resetConfig);
      }
    },
  );
  return logs;
}

it("reads the gate live, but env settings only on initialization or reset", () => {
  const env = {
    EVALSHIFT_CAPTURE: "",
    EVALSHIFT_MAX_CAPTURES: "50",
    EVALSHIFT_DEDUP: "false",
    EVALSHIFT_SAMPLE_RATE: "0",
    EVALSHIFT_CAPTURE_TTL: "0.0",
  };
  configured(env, () => {
    assert.equal(isCaptureEnabled(), false);
    assert.deepEqual(currentConfig(), {
      sink: null,
      sinkError: null,
      dedup: false,
      sampleRate: 0,
      captureTtl: null,
      maxCaptures: 50,
      requireModelCall: false,
    });
    env.EVALSHIFT_CAPTURE = " YES ";
    env.EVALSHIFT_MAX_CAPTURES = "none";
    env.EVALSHIFT_SAMPLE_RATE = "off";
    assert.equal(isCaptureEnabled(), true);
    assert.equal(currentConfig().maxCaptures, 50);
    resetConfig();
    assert.equal(currentConfig().maxCaptures, null);
    assert.equal(currentConfig().sampleRate, null);
  });
});

it("applies explicit overrides, leaves omitted options alone and resets to environment defaults", () => {
  configured(
    { EVALSHIFT_DEDUP: "false", EVALSHIFT_MAX_CAPTURES: "bad", EVALSHIFT_CAPTURE_TTL: "12" },
    () => {
      const sink = { write: () => undefined };
      assert.equal(currentConfig().maxCaptures, 200);
      assert.equal(currentConfig().captureTtl, 12);
      configure({ sink, dedup: true, maxCaptures: 5, captureTtl: 60, requireModelCall: true });
      configure({ sampleRate: 0.25, requireModelCall: undefined });
      configure({});
      assert.equal(currentConfig().sink, sink);
      assert.deepEqual(currentConfig(), {
        sink,
        sinkError: null,
        sampleRate: 0.25,
        dedup: true,
        maxCaptures: 5,
        captureTtl: 60,
        requireModelCall: true,
      });
      configure({ maxCaptures: null, captureTtl: null, sampleRate: null, sink: null });
      assert.equal(currentConfig().maxCaptures, null);
      assert.equal(currentConfig().sink, null);
      assert.equal(currentConfig().requireModelCall, true);
      resetConfig();
      assert.equal(currentConfig().requireModelCall, false);
      assert.equal(currentConfig().dedup, false);
    },
  );
});

it("defers store errors until enabled, warns once and never exposes the URI", () => {
  const env = { EVALSHIFT_CAPTURE_STORE: "s3://secret@bucket", EVALSHIFT_CAPTURE: "0" };
  const logs = configured(env, () => {
    assert.doesNotThrow(requireSinkReady);
    assert.equal(isCaptureEnabled(), false);
    env.EVALSHIFT_CAPTURE = "on";
    assert.equal(isCaptureEnabled(), false);
    assert.equal(isCaptureEnabled(), false);
    let first: unknown;
    assert.throws(requireSinkReady, (e) => {
      first = e;
      return (
        e instanceof SinkConfigurationError &&
        e.message.startsWith("EVALSHIFT_CAPTURE_STORE is not a valid store URI.") &&
        !e.message.includes("secret")
      );
    });
    assert.throws(
      () => configure({ dedup: false }),
      (e) => e instanceof SinkConfigurationError && e !== first,
    );
    assert.equal(currentConfig().dedup, true);
    configure({ sink: { write() {} } });
    assert.doesNotThrow(requireSinkReady);
    assert.equal(isCaptureEnabled(), true);
  });
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs.join(" "), /secret|bucket@/);
});

it("blocks valid stores in this prerelease and allows an explicit local override", () => {
  configured({ EVALSHIFT_CAPTURE: "true", EVALSHIFT_CAPTURE_STORE: "gs://private-bucket" }, () => {
    assert.throws(requireSinkReady, /this prerelease/);
    assert.doesNotMatch(currentConfig().sinkError ?? "", /private-bucket/);
    configure({ sink: null });
    assert.equal(isCaptureEnabled(), true);
  });
});

it("ignores the obsolete store variable and blank stores", () => {
  configured(
    { EVALSHIFT_CAPTURE: "true", EVALSHIFT_CAPTURE_STORE: "  ", EVALSHIFT_SINK: "s3://old" },
    () => {
      assert.equal(isCaptureEnabled(), true);
      assert.equal(currentConfig().sinkError, null);
      assert.equal(resolveBase("a//b/./../c/").replaceAll("\\", "/"), "a/b/../c");
    },
  );
});

it("matches Python numeric parsing without accepting JS-only number syntax", () => {
  assert.equal(envOptionalInt("𝟑_٤", null), 34);
  assert.equal(envOptionalFloat(" +١.٢e-٢ ", null), 0.012);
  for (const raw of ["1__0", "1_", "_2", "1.0_e2", "0xff", "0b11", "1e+", "\ufeff2"]) {
    assert.equal(envOptionalFloat(raw, null), null);
    assert.equal(envOptionalInt(raw, null), null);
  }
});

it("does not echo credentials or invalid account names in URI errors", () => {
  for (const raw of [
    "s3://token@bucket",
    "az://bad／token/path",
    "s3://[token]",
    "gs://bucket?key=token",
    "token/path",
  ]) {
    assert.throws(
      () => parseStoreUri(raw),
      (e) => e instanceof Error && !e.message.includes("token"),
    );
  }
});
