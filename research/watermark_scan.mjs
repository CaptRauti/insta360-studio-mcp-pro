// research/watermark_scan.mjs — B4.2 data baseline: the watermark groups across the whole corpus.
//
// Extends watermark_probe.mjs (single project + three sample files) to every container on this
// machine and reports, split by container family:
//   - which watermark groups appear, how often (occurrences, not file counts)
//   - the value distribution of every field of every group
//   - the path origins (empty / :resource / Download / other) per group
//   - every specimen that is NOT at the measured default — the files that can serve as round-trip input
//   - the XML-era elements that hold watermark settings (names only; the mapping is unmeasured)
// The GUI measurement itself lives in docs/FEATURE_SURVEY.md §22; this file is the data-side half.
//
// Corpus on this machine (measured): 13 projects (.insproj incl. Studio's own `_backup` copies),
// 920 JSON + 417 XML `.insprj`. `.insproj` are collected under D:/Dokumente/Insta360/Studio
// (startup.ini workspace_location), `.insprj` via mediaProjectRoots(); file dedupe keeps double
// roots honest.
//
// Run: node research/watermark_scan.mjs [out.json]
import { readdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mediaProjectRoots, detectEncoding, xmlToObject } from "../src/insprj.mjs";

const GROUPS = ["exclusive_watermark", "logo_watermark", "flat_logo_watermark", "time_watermark"];
const XML_HINT = ["logo", "watermark", "time", "dashboard"]; // element names containing these

function walk(o, visit) {
  if (o && typeof o === "object") {
    visit(o);
    for (const v of Object.values(o)) walk(v, visit);
  }
}

function collect(root, ext, depth = 0, out = []) {
  if (!existsSync(root) || depth > 5) return out;
  for (const e of readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, e.name);
    if (e.isDirectory()) collect(p, ext, depth + 1, out);
    else if (e.name.toLowerCase().endsWith(ext) && !e.name.toLowerCase().endsWith(".bak")) out.push(p);
  }
  return out;
}

function classify(p) {
  if (!p) return "empty";
  if (p.startsWith(":resource")) return ":resource";
  if (/\/download\/watermark\//i.test(p)) return "Download/watermark";
  return "other";
}

// The baseline per container family is computed from the data (the mode of each field within that
// family), not hard-coded: `:resource/default_logo_0.png` is the mode for the path fields in
// .insproj-land, `""` in .insprj-land, and `clipAspectRatio` differs between the two families
// (8 in .insprj-json, 0 in .insproj) — so a single global default would have made the majority
// look like a specimen. A specimen is an occurrence that deviates from its own family's mode.
// The `:resource` trap (docs/INSPRJ_SCHEMA.md §Watermark) stays visible in the distributions.
const CONTAINER_FAMILIES = ["insproj", "insproj-backup", "insprj-json", "insprj-xml-logo"];
const stats = {};
const occurrences = []; // {fam, file, clip, group, obj} — everything seen
for (const fam of CONTAINER_FAMILIES) {
  stats[fam] = {};
  for (const g of GROUPS) stats[fam][g] = { occurrences: 0, enabledTrue: 0, fields: {}, origins: { empty: 0, ":resource": 0, "Download/watermark": 0, other: 0 }, specimens: [] };
}
const compositionsShape = new Map(); // JSON.stringify of a non-empty compositions value
const counts = { files: { insproj: new Set(), "insproj-backup": new Set(), "insprj-json": new Set(), "insprj-xml-logo": new Set() }, clips: { json: 0, xml: 0 } };

function record(fam, file, clipName, group, obj) {
  occurrences.push({ fam, file, clip: clipName, group, obj });
}

// --- containers ---------------------------------------------------------------------------

const STUDIO = "D:/Dokumente/Insta360/Studio"; // startup.ini workspace_location; holds MCP_Tests + TimelineProject
const roots = mediaProjectRoots();

const insprojFiles = existsSync(STUDIO) ? collect(STUDIO, ".insproj") : [];
const insprjFiles = roots.reduce((acc, r) => collect(r.dir, ".insprj", 0, acc), []);
const seen = new Set(); // file dedupe (roots can overlap)

const parse = (file, raw) => {
  const enc = detectEncoding(raw);
  if (enc === "json") { try { return JSON.parse(raw); } catch { return null; } }
  if (enc === "xml") return xmlToObject(raw);
  return null;
};

function recordGroup(fam, file, clipName, group, obj) {
  record(fam, file, clipName, group, obj);
}

// .insproj: groups live directly under each clip object, plus the document level.
// `_backup.insproj` is Studio's own copy, not a project — counted separately so the
// corpus statement stays "13 projects + 920 JSON + 417 XML".
for (const file of insprojFiles) {
  if (seen.has(file)) continue; seen.add(file);
  const raw = readFileSync(file, "utf8");
  const doc = parse(file, raw);
  if (!doc) continue;
  const fam = /_backup\.insproj$/i.test(file) ? "insproj-backup" : "insproj";
  counts.files[fam].add(file);
  walk(doc, (o) => { for (const g of GROUPS) if (o[g] && typeof o[g] === "object") recordGroup(fam, file, o.name ?? null, g, o[g]); });
}

// .insprj: JSON clips under projects[].clip; XML schemes carry the legacy `logo` element.
for (const file of insprjFiles) {
  if (seen.has(file)) continue; seen.add(file);
  const raw = readFileSync(file, "utf8");
  const doc = parse(file, raw);
  if (!doc) continue;
  const isXml = detectEncoding(raw) === "xml";
  const fam = isXml ? "insprj-xml-logo" : "insprj-json";
  counts.files[fam].add(file);
  const clips = isXml
    ? (Array.isArray(doc?.project?.schemes?.scheme) ? doc.project.schemes.scheme : doc?.project?.schemes?.scheme ? [doc.project.schemes.scheme] : [])
    : ((Array.isArray(doc?.projects) ? doc.projects : []).map((p) => p.clip).filter(Boolean));
  for (const clip of clips) {
    if (!clip || typeof clip !== "object") continue;
    counts.clips[isXml ? "xml" : "json"] += 1;
    if (isXml) {
      walk(clip, (o) => {
        if (o.logo && typeof o.logo === "object") {
          recordGroup(fam, file, o.name ?? clip.meta?.name ?? null, "logo_watermark", o.logo);
        }
      });
      continue;
    }
    for (const g of GROUPS) if (clip[g] && typeof clip[g] === "object") recordGroup(fam, file, clip.name ?? null, g, clip[g]);
  }
}

// pass 1: aggregate everything the containers section recorded
for (const o of occurrences) {
  const t = stats[o.fam][o.group];
  t.occurrences += 1;
  for (const [k, v] of Object.entries(o.obj)) {
    const b = (t.fields[k] ??= {});
    b[JSON.stringify(v)] = (b[JSON.stringify(v)] ?? 0) + 1;
    if (k === "selectedPath" || k === "selectedLogoWatermarkPath") t.origins[classify(typeof v === "string" ? v : "")] += 1;
    const enableKey = k === "enable" || k === "enableLogoWatermark" || k === "enableFlatLogoWatermark" || k === "enableTimeWatermark";
    if (enableKey && v === true) t.enabledTrue += 1;
  }
  if (o.obj.compositions && typeof o.obj.compositions === "object" && Object.keys(o.obj.compositions).length) {
    compositionsShape.set(JSON.stringify(o.obj.compositions), (compositionsShape.get(JSON.stringify(o.obj.compositions)) ?? 0) + 1);
  }
}

// pass 2: specimens = occurrences that deviate from their own family's mode
function modeOf(fam, group, field) {
  const t = stats[fam][group].fields[field];
  if (!t) return null;
  return Object.entries(t).sort((a, b) => b[1] - a[1])[0][0];
}
for (const o of occurrences) {
  const t = stats[o.fam][o.group];
  let dev = false;
  for (const [k, v] of Object.entries(o.obj)) {
    const m = modeOf(o.fam, o.group, k);
    if (m === null) continue;
    if (JSON.stringify(v) !== m) { dev = true; break; }
  }
  if (dev) t.specimens.push({ file: o.file, clip: o.clip, obj: o.obj });
}

// --- print ---------------------------------------------------------------------------------

const L = [];
const log = (s) => { L.push(s); console.log(s); };
log(`# watermark scan — B4.2 data baseline (${new Date().toISOString().slice(0, 10)})`);
log(`# containers: ${counts.files.insproj.size} projects (.insproj, primary) + ${counts.files["insproj-backup"].size} Studio _backup copies;`);
log(`#   .insprj: ${counts.files["insprj-json"].size} JSON (${counts.clips.json} clips) + ${counts.files["insprj-xml-logo"].size} XML (${counts.clips.xml} schemes)`);
log(`#   occurrence counts below include the _backup copies`);
log("");

for (const fam of CONTAINER_FAMILIES) {
  log(`## ${fam}`);
  for (const g of GROUPS) {
    const t = stats[fam][g];
    if (!t.occurrences) { log(`   ${g}: 0`); continue; }
    log(`   ${g}: ${t.occurrences} occurrences, enable=true ${t.enabledTrue}`);
    for (const [f, dist] of Object.entries(t.fields)) {
      const vals = Object.entries(dist).sort((a, b) => b[1] - a[1]);
      log(`      ${f} (${vals.length} distinct): ${vals.slice(0, 8).map(([k, n]) => `${k}×${n}`).join(", ")}${vals.length > 8 ? ` …+${vals.length - 8}` : ""}`);
    }
    log(`      paths: ${JSON.stringify(t.origins)}`);
    if (t.specimens.length) log(`      SPECIMENS ${t.specimens.length}: ${t.specimens.slice(0, 6).map((s) => `${path.basename(s.file)} clip=${s.clip} ${JSON.stringify(s.obj)}`).join("\n         ")}${t.specimens.length > 6 ? `\n         …+${t.specimens.length - 6}` : ""}`);
  }
  log("");
}

log(`## compositions — non-empty occurrences: ${[...compositionsShape.values()].reduce((a, b) => a + b, 0)}`);
for (const [shape, n] of compositionsShape) log(`   ${n}× ${shape}`);
log("");

const allSpecimens = [];
for (const fam of CONTAINER_FAMILIES) for (const g of GROUPS) for (const s of stats[fam][g].specimens) allSpecimens.push({ container: fam, group: g, ...s });
log(`## all non-default specimens (${allSpecimens.length})`);
for (const s of allSpecimens) log(`   ${s.container} ${path.basename(s.file)} clip=${s.clip} ${s.group} = ${JSON.stringify(s.obj)}`);

const outArg = process.argv[2];
if (outArg) {
  writeFileSync(outArg, JSON.stringify({ corpus: { note: "13 projects + 920 JSON + 417 XML .insprj (measured)", families: Object.fromEntries(Object.entries(counts.files).map(([k, v]) => [k, v.size])), clips: counts.clips }, stats, compositions: Object.fromEntries(compositionsShape), specimens: allSpecimens, log }, null, 2));
  console.log(`\n# wrote ${outArg}`);
}
