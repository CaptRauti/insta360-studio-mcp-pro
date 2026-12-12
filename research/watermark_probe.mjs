// research/watermark_probe.mjs — B4.2: what the watermark dialog writes.
// Reads the project .insproj (exclusive_watermark, logo_watermark, flat_logo_watermark,
// time_watermark) and the media-page .insprj (logo_watermark, flat_logo_watermark,
// time_watermark) and prints the structures so the B4.2 dialog measurement has a
// data-side baseline. Usage: node research/watermark_probe.mjs [projectDir]
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const KEYS = ["exclusive_watermark", "logo_watermark", "flat_logo_watermark", "time_watermark"];

function findAll(o, key, path, out) {
  if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o)) {
      const p = path ? `${path}.${k}` : k;
      if (k === key) out.push([p, v]);
      findAll(v, key, p, out);
    }
  }
  return out;
}

const projectDir = process.argv[2] ?? "D:/Dokumente/Insta360/Studio/TimelineProject/mcpKey";
console.log(`# watermark probe — ${projectDir}\n`);

// .insproj
for (const f of readdirSync(projectDir)) {
  if (!f.endsWith(".insproj") || f.endsWith(".bak")) continue;
  const d = JSON.parse(readFileSync(join(projectDir, f), "utf8"));
  for (const key of KEYS) {
    for (const [p, v] of findAll(d, key, "", [])) {
      console.log(`INSPROJ ${p} = ${JSON.stringify(v)}`);
    }
  }
}

// .insprj — media-page project files: one per media file under FootageProject/<hash>/
const fpRoot = "D:/Dokumente/Insta360/Studio/FootageProject";
if (existsSync(fpRoot)) {
  let n = 0;
  for (const hash of readdirSync(fpRoot)) {
    const f = join(fpRoot, hash, "footage_project.insprj");
    if (!existsSync(f)) continue;
    n += 1;
    if (n > 3) continue; // first three are enough for the structure
    const d = JSON.parse(readFileSync(f, "utf8"));
    for (const key of KEYS) {
      for (const [p, v] of findAll(d, key, "", [])) {
        console.log(`INSPRJ  ${hash} ${p} = ${JSON.stringify(v)}`);
      }
    }
  }
  console.log(`\n# ${n} .insprj total`);
}