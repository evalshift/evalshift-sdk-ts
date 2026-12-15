function roundEven(value: number): number {
  const whole = Math.floor(value);
  return value - whole === 0.5 && whole % 2 === 0 ? whole : Math.round(value);
}

export function latencyMs(start: number, end: number): number {
  return roundEven((end - start) * 1000);
}

export function isoTimestamp(ts: number): string {
  let seconds = Math.trunc(ts);
  let micros = roundEven((ts - seconds) * 1_000_000);
  if (micros < 0) {
    seconds--;
    micros += 1_000_000;
  }
  if (micros === 1_000_000) {
    seconds++;
    micros = 0;
  }
  const base = new Date(seconds * 1000).toISOString().slice(0, -5);
  const fraction = micros ? `.${String(micros).padStart(6, "0")}` : "";
  return `${base}${fraction}+00:00`;
}
