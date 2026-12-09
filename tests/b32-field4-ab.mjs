// B3.2 live harness — three runs over the canonical single-source photo route
// (the only photo type proven to write a real file, JPG_SEQUENCE), requests
// byte-equal except for the field under test:
//   baseline : as the server sends it today
//   test     : + LocalExtraParams field4 = {positionZ:1} — the old videoFxZOrder
//              slot, which 6.1.1's descriptor no longer carries
//   control  : byte-identical to baseline, to prove determinism
// Measured 2026-12-09 on Studio 6.1.1: baseline == control == test, 18,266,497
// bytes each -> the field is sent but not read. Run with Studio open; the
// exporter must be alive. Output lands per run in its own folder.
import fs from "node:fs";
import path from "node:path";

import {
  discoverExporter, unaryCall, fieldInt, fieldBytes,
} from "../src/grpc-client.mjs";
import {
  buildExportParams,
  buildExportHeader,
  buildLocalImageExportParam,
  buildSourceGroup,
  decodeExportReply,
} from "../src/exporter.mjs";

const SRC = process.argv[2] || "C:/Users/stefa/Desktop/Nightsky Luna.jpg";
const ROOT = process.argv[3] || "C:/Users/stefa/AppData/Local/hermes/cache/scratch/b32-harness";
fs.mkdirSync(ROOT, { recursive: true });
const TS = 1700000000000; // identical in all three requests: only the tested field may differ

const { port } = await discoverExporter();

function buildRun(label, withField4) {
  const imageExportParam = buildLocalImageExportParam({
    sourceGroup: buildSourceGroup({ sourceFiles: [SRC] }),
  });
  const exportHeader = buildExportHeader({
    taskId: `b32h-${label}-${TS}`,      // equal length across labels
    savePath: `${ROOT}/out-${label}`,   // equal length
  });
  const parts = [fieldInt(1, 5), fieldBytes(3, imageExportParam)]; // JPG_SEQUENCE
  if (withField4) parts.push(fieldBytes(4, fieldInt(1, 1)));       // positionZ = 1
  return buildExportParams({ exportHeader, localExtraParams: Buffer.concat(parts) });
}

function buildHeartBeat(count) { return Buffer.concat([fieldInt(1, count)]); }

async function run(label, withField4) {
  const payload = buildRun(label, withField4);
  console.log(`\n[${label}] payload ${payload.length} bytes | field4=${withField4}`);
  const reply = decodeExportReply(await unaryCall({ port, path: "/service.Export2.Export2/StartExporting", payload, timeoutMs: 120000 }));
  console.log("   answer:", JSON.stringify(reply));
  const folder = path.join(ROOT, `out-${label}`);
  let landed = null;
  for (let i = 1; i <= 25 && !landed; i += 1) {
    try { await unaryCall({ port, path: "/service.Export2.Export2/SendHeartBeatPackage", payload: buildHeartBeat(i), timeoutMs: 15000 }); } catch {}
    if (fs.existsSync(folder)) {
      const inner = fs.readdirSync(folder).filter((n) => fs.statSync(path.join(folder, n)).isFile());
      if (inner.length > 0) landed = path.join(folder, inner[0]);
    }
    if (!landed) await new Promise((r) => setTimeout(r, 3000));
  }
  console.log(`   landed: ${landed || "NONE"}`);
  return landed;
}

const base = await run("base", false);   // as the server sends it
const test = await run("test", true);    // + field4 {positionZ:1}
const ctrl = await run("ctrl", false);   // byte-identical to base

const read = (p) => (p ? fs.readFileSync(p) : null);
const a = read(base), b = read(test), c = read(ctrl);
console.log("\n=== verdict ===");
if (!a || !b || !c) console.log("mindestens ein Lauf ohne Datei -> kein Binär-Vergleich möglich");
else {
  console.log("base vs ctrl (identische Requests, Determinismus):", a.equals(c) ? "IDENTICAL" : "DIFFERENT");
  console.log("base vs test (field4 {positionZ:1} gesendet):     ", a.equals(b) ? "IDENTICAL -> Feld wird nicht gelesen" : "DIFFERENT -> Feld wird gelesen");
  console.log("bytes:", a.length);
}
