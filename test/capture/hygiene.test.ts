import assert from "node:assert/strict";
import { existsSync, readdirSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { capture } from "../../src/capture/api.js";
import { recordModelCall } from "../../src/capture/model.js";
import { configure } from "../../src/config.js";
import { FileSink } from "../../src/sinks/file.js";
import { options, recording } from "./setup.js";

it("samples before calling the sink and deduplicates successful and failed inputs", (t) =>
  recording(t, (_, env) => {
    const dir = join(String(env.EVALSHIFT_DIR), "captures", "test");
    configure({ sink: new FileSink(), dedup: true, sampleRate: 0 });
    let fail = false;
    const run = capture.agent(options, (n: number) => {
      if (fail) throw new Error("host");
      return n;
    });
    assert.equal(run(1), 1);
    assert.equal(existsSync(dir), false);
    configure({ sampleRate: 1 });
    run(1);
    run(1);
    run(2);
    fail = true;
    assert.throws(() => run(1), /host/);
    assert.equal(readdirSync(dir).length, 2);
    fail = false;
    configure({ dedup: false });
    run(1);
    run(1);
    assert.equal(readdirSync(dir).length, 4);
  }));
it("expires old captures and caps file count without evicting toolsets", (t) =>
  recording(t, (_, env) => {
    const root = String(env.EVALSHIFT_DIR);
    const dir = join(root, "captures", "test");
    configure({ sink: new FileSink(), maxCaptures: 2, captureTtl: 60 });
    const run = capture.agent(options, (name: string) =>
      recordModelCall({ modelId: "m", tools: [{ name }] }),
    );
    run("one");
    const old = join(dir, String(readdirSync(dir)[0]));
    utimesSync(old, 1, 1);
    run("two");
    assert.equal(existsSync(old), false);
    assert.equal(readdirSync(dir).length, 1);
    run("three");
    run("four");
    assert.equal(readdirSync(dir).length, 2);
    assert.equal(readdirSync(join(root, "toolsets")).length, 4);
  }));
