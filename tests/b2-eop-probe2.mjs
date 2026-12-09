// EOP check (production, post-patch): today's containers must read end-to-end.
import { parseFrames, decodeFrame, verifyKeystream } from "../src/log-decrypt.mjs";
import { readLogTail } from "../src/logs.mjs";
import { readFileSync } from "node:fs";

const ROOT = "C:/Users/stefa/AppData/Local/Insta360/Insta360 Studio/log/studio";
const FILES = {
  "6.0.10 main":     [ROOT + "/2026_12_09_14_23_32_30860/2026_12_09_14_23_34_35428.log", "14:23:34", "35428"],
  "6.0.10 export":   [ROOT + "/2026_12_09_14_23_32_30860/2026_12_09_14_24_15_export_40756.log", "14:24:15", "40756"],
  "6.0.10 thumbnail":[ROOT + "/2026_12_09_14_23_32_30860/2026_12_09_14_24_15_thumbnail_40892.log", "14:24:15", "40892"],
  "6.1.1 main":      [ROOT + "/2026_12_09_14_30_14_40432/2026_12_09_14_30_21_main_40676.log", "14:30:21", "40676"],
  "6.1.1 export":    [ROOT + "/2026_12_09_14_30_14_40432/2026_12_09_14_30_56_export_36176.log", "14:30:56", "36176"],
  "6.1.1 thumbnail": [ROOT + "/2026_12_09_14_30_14_40432/2026_12_09_14_30_56_thumbnail_36360.log", "14:30:56", "36360"],
};
for (const [label, [f, ts, pid]] of Object.entries(FILES)) {
  const buf = readFileSync(f);
  const frames = parseFrames(buf, { limit: 4 });
  const first = frames.length ? decodeFrame(frames[0].payload).slice(0, 46) : "(no frames)";
  const check = verifyKeystream(buf.subarray(0, 8192), f.split("/").pop());
  const r = await readLogTail({ file: f, lines: 3 });
  console.log(`${label}: frames(head)=${frames.length} first="${first}" verify=${check.ok} readable=${r.readable} decrypted=${r.decrypted} total=${r.totalLines ?? 0} firstLine="${(r.lines?.[0] ?? "").slice(0, 46)}"`);
}
