import type { CaptureEnvelope } from "../trace/models.js";
import type { Sink } from "./base.js";
export class MemorySink implements Sink {
  private items: CaptureEnvelope[] = [];
  write(envelope: CaptureEnvelope): void {
    this.items.push(envelope);
  }
  get captures(): readonly CaptureEnvelope[] {
    return this.items.slice();
  }
  flush(): CaptureEnvelope[] {
    const result = this.items;
    this.items = [];
    return result;
  }
}
