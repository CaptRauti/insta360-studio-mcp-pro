// EOP check: current production code on today's container, no changes
import { parseFrames, decodeFrame, verifyKeystream, KEYSTREAM } from "../src/log-decrypt.mjs";
import { readFileSync } from "node:fs";

const files = {
  "6.0.10": "C:/Users/stefa/AppData/Local/Insta360/Insta360 Studio/log/studio/2026_12_09_14_23_32_30860/2026_12_09_14_23_34_35428.log",
  "6.1.1":  "C:/Users/stefa/AppData/Local/Insta360/Insta360 Studio/log/studio/2026_12_09_14_30_14_40432/2026_12_09_14_30_21_main_40676.log",
};
for (const [label, f] of Object.entries(files)) {
  const buf = readFileSync(f);
  const frames = parseFrames(buf, { limit: 6 });
  console.log(`--- ${label}: frames parsed:`, frames.length);
  for (const fr of frames.slice(0, 3)) console.log("   ", decodeFrame(fr.payload).slice(0, 60));
  const check = verifyKeystream(buf.subarray(0, 8192), f.split("/").pop());
  console.log("   verifyKeystream(head 8192):", check.ok, check.reason ?? "", (check.lines?.[0] ?? "").slice(0, 60));
}
