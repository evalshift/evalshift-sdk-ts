import { AsyncLocalStorage } from "node:async_hooks";
import { resetRegistry } from "./hygiene/dedup.js";
import { shouldCapture } from "./hygiene/sample.js";
import { guard, warnOnce } from "./safety.js";
import { seams } from "./seams.js";
import type { Sink } from "./sinks/base.js";
import { FileSink } from "./sinks/file.js";
import { HygieneSink } from "./sinks/hygiene.js";
import { slot } from "./state.js";
import { parseStoreUri, STORE_URI_FORMS } from "./stores/uri.js";
import { strip } from "./text.js";

export const ENV = Object.freeze({
  capture: "EVALSHIFT_CAPTURE",
  dir: "EVALSHIFT_DIR",
  max_captures: "EVALSHIFT_MAX_CAPTURES",
  capture_ttl: "EVALSHIFT_CAPTURE_TTL",
  dedup: "EVALSHIFT_DEDUP",
  sample_rate: "EVALSHIFT_SAMPLE_RATE",
  capture_layout: "EVALSHIFT_CAPTURE_LAYOUT",
  capture_store: "EVALSHIFT_CAPTURE_STORE",
});

const truthy = new Set(["1", "true", "yes", "on"]);
const falsy = new Set(["0", "false", "no", "off", "none", "unlimited"]);
const numericOff = new Set(["", "none", "unlimited", "off"]);

export function envBool(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  const text = strip(raw).toLowerCase();
  if (truthy.has(text)) return true;
  return falsy.has(text) ? false : fallback;
}

const decimal = /\p{Nd}/u;
function asciiDigit(char: string): string {
  if (char >= "0" && char <= "9") return char;
  const point = char.codePointAt(0) ?? 0;
  let start = point;
  while (decimal.test(String.fromCodePoint(start - 1))) start--;
  // Adjacent Unicode decimal sets are consecutive groups of ten digits.
  return String((point - start) % 10);
}

function digits(raw: string): string {
  return raw.replace(/\p{Nd}/gu, asciiDigit).replace(/(?<=\d)_(?=\d)/gu, "");
}

function parsePythonInt(text: string): number | undefined {
  const s = digits(text);
  return /^[+-]?\d+$/u.test(s) ? Number(s) : undefined;
}

function parsePythonFloat(text: string): number | undefined {
  if (/^[+-]?nan$/u.test(text)) return Number.NaN;
  if (/^[+-]?inf(?:inity)?$/u.test(text)) return text.startsWith("-") ? -Infinity : Infinity;
  const s = digits(text);
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/u.test(s) ? Number(s) : undefined;
}

export function envOptionalInt(raw: string | null, fallback: number | null): number | null {
  if (raw === null) return fallback;
  const text = strip(raw).toLowerCase();
  if (numericOff.has(text)) return null;
  const value = parsePythonInt(text);
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return value <= 0 ? null : value;
}

export function envOptionalFloat(raw: string | null, fallback: number | null): number | null {
  if (raw === null) return fallback;
  const text = strip(raw).toLowerCase();
  return numericOff.has(text) ? null : (parsePythonFloat(text) ?? fallback);
}

export function captureTtl(raw: string | null): number | null {
  const ttl = envOptionalFloat(raw, null);
  return ttl === 0 ? null : ttl;
}

export function gateOn(): boolean {
  return envBool(seams.env()[ENV.capture] ?? null, false);
}

export class SinkConfigurationError extends Error {
  override name = "SinkConfigurationError";
}

interface CaptureConfig {
  sink: Sink | null;
  sampleRate: number | null;
  dedup: boolean;
  maxCaptures: number | null;
  captureTtl: number | null;
  requireModelCall: boolean;
}

export type ConfigureOptions = { [K in keyof CaptureConfig]?: CaptureConfig[K] | undefined };
interface State extends CaptureConfig {
  sinkError: string | null;
}

// Cloud clients arrive in stage 5. Never fall back to writing locally or retain a raw URI.
function storeError(raw: string | undefined): string | null {
  if (!raw || !strip(raw)) return null;
  try {
    parseStoreUri(raw);
  } catch {
    return `${ENV.capture_store} is not a valid store URI. Accepted forms: ${STORE_URI_FORMS}. Credentials never go in the URI.`;
  }
  return `${ENV.capture_store} is set, but this prerelease of evalshift-sdk cannot write to an object store yet. Unset it to capture to disk.`;
}

function fromEnvironment(): State {
  const env = seams.env();
  return {
    sink: null,
    sampleRate: envOptionalFloat(env[ENV.sample_rate] ?? null, null),
    dedup: envBool(env[ENV.dedup] ?? null, true),
    maxCaptures: envOptionalInt(env[ENV.max_captures] ?? null, 200),
    captureTtl: captureTtl(env[ENV.capture_ttl] ?? null),
    requireModelCall: false,
    sinkError: storeError(env[ENV.capture_store]),
  };
}

const overrides = slot("configOverrides", () => new AsyncLocalStorage<State>());
export function withFreshConfig<T>(fn: () => T): T {
  return overrides.run(fromEnvironment(), fn);
}
function state(): State {
  return overrides.getStore() ?? slot("config", fromEnvironment);
}
export function currentConfig(): Readonly<State> {
  return state();
}

export function resetConfig(): void {
  resetRegistry();
  Object.assign(state(), fromEnvironment());
}

export function requireSinkReady(): void {
  const error = guard("check capture store", () => {
    const message = state().sinkError;
    return message && gateOn() ? message : null;
  });
  if (error) throw new SinkConfigurationError(error);
}

export function isCaptureEnabled(): boolean {
  if (!gateOn()) return false;
  const error = state().sinkError;
  if (!error) return true;
  warnOnce("store-blocked", `capture disabled: ${error}`);
  return false;
}

export function configure(options: ConfigureOptions): void {
  const config = state();
  if (options.sink === undefined) requireSinkReady();
  else {
    config.sink = options.sink;
    config.sinkError = null;
  }
  if (options.sampleRate !== undefined) config.sampleRate = options.sampleRate;
  if (options.dedup !== undefined) config.dedup = options.dedup;
  if (options.maxCaptures !== undefined) config.maxCaptures = options.maxCaptures;
  if (options.captureTtl !== undefined) config.captureTtl = options.captureTtl;
  if (options.requireModelCall !== undefined) config.requireModelCall = options.requireModelCall;
}

export function activeSink(): Sink {
  const config = state();
  const sink = config.sink ?? new FileSink();
  return config.dedup || config.maxCaptures !== null || config.captureTtl !== null
    ? new HygieneSink(sink, config)
    : sink;
}
export function shouldCaptureNow(key: string | null = null): boolean {
  return guard("sample capture", () => shouldCapture(state().sampleRate, key)) !== false;
}
