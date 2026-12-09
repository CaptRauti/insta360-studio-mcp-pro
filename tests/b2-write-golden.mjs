// one-shot: write the golden fixture from production output, byte-exact
import { decryptLog } from "../src/log-decrypt.mjs";
import { readFileSync, writeFileSync } from "node:fs";

const f = "C:/Users/stefa/AppData/Local/Insta360/Insta360 Studio/log/studio/2026_12_09_14_30_14_40432/2026_12_09_14_30_21_main_40676.log";
const out = {
  measured: "2026-12-09, first 20 resolver lines byte-exact; digit columns carry the single-file character prior",
  session: "2026_12_09_14_30_14_40432",
  file: "2026_12_09_14_30_21_main_40676.log",
  firstLines: decryptLog(readFileSync(f), { file: "2026_12_09_14_30_21_main_40676.log" }).lines.slice(0, 20),
};
writeFileSync("tests/fixtures/golden/611-main-first-lines.json", JSON.stringify(out, null, 2) + "\n");
console.log("wrote", out.firstLines.length, "lines");
