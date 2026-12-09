// B2.2 golden-real test (written FIRST): today's containers must read end-to-end.
// Measured 2026-12-09: the frame magic is bf08af29 from 6.0.10 on (frames reach the
// parser through its byte-by-byte resync); the shipped keystream is UNCHANGED and
// decodes both sessions, so the test locks that the reader sees the real format.
import test from "node:test";
import assert from "node:assert/strict";
import { readLogTail } from "../src/logs.mjs";

const ROOT = "C:/Users/stefa/AppData/Local/Insta360/Insta360 Studio/log/studio";
const FILES = [
  // path, log line must carry pid; structure check via regex
  [ROOT + "/2026_12_09_14_23_32_30860/2026_12_09_14_23_34_35428.log", "35428"],
  [ROOT + "/2026_12_09_14_30_14_40432/2026_12_09_14_30_21_main_40676.log", "40676"],
];
const STRUCTURED = /\d\d:\d\d:\d\d\.\d\d\d/;

for (const [file, pid] of FILES) {
  test(`golden-real: ${pid} container reads end-to-end on 6.1.1-era cipher`, async () => {
    const r = await readLogTail({ file, lines: 5 });
    assert.equal(r.readable, true, `readable, got: ${JSON.stringify(r)}`);
    assert.equal(r.decrypted, true);
    assert.ok(r.totalLines >= 5, `expected several decrypted lines, got ${r.totalLines}`);
    assert.ok(r.lines.some((l) => STRUCTURED.test(l) && l.includes(pid)),
      `a line must carry the pid ${pid} the file name states, got: ${JSON.stringify(r.lines)}`);
    assert.ok(r.lines.some((l) => STRUCTURED.test(l)), "tail lines must show the log format");
  });
}
