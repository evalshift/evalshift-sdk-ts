import { sha256Hex } from "../json/hash.js";
import { seams } from "../seams.js";
export function conversationDraw(key: string): number {
  const hex = sha256Hex(`evalshift-sample:${key}`).slice(0, 16);
  return Number(BigInt(`0x${hex}`)) / 2 ** 64;
}
export function shouldCapture(
  rate: number | null,
  key: string | null = null,
  draw: () => number = seams.random,
): boolean {
  if (rate === null || rate >= 1) return true;
  if (rate <= 0) return false;
  return (key === null ? draw() : conversationDraw(key)) < rate;
}
