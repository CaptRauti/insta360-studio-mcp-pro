// where Python and production disagree on today's layout
import { parseFrames, decodeFrame, KEYSTREAM, verifyKeystream } from "../src/log-decrypt.mjs";
import { readFileSync } from "node:fs";
const f = "C:/Users/stefa/AppData/Local/Insta360/Insta360 Studio/log/studio/2026_12_09_14_23_32_30860/2026_12_09_14_23_34_35428.log";
const b = readFileSync(f);
console.log("bytes 50..58:", b.subarray(50, 58).toString("hex"));
console.log("bytes 62..78:", b.subarray(62, 78).toString("hex"));
console.log("parseFrames from 16:", parseFrames(b, { limit: 3 }).length);
console.log("parseFrames from 50:", parseFrames(b, { limit: 3, start: 50 }).length);
const fr = parseFrames(b, { limit: 2, start: 50 });
for (const x of fr) console.log("  frame offset", x.offset, "len", x.payload.length, "->", decodeFrame(x.payload).slice(0, 50));
console.log("verifyKeystream(head, name):", verifyKeystream(b.subarray(0, 8192), "2026_12_09_14_23_34_35428.log").ok);
