// B3.2 discriminating measurement, native-FS edition (Node runs from the native
// project dir, all paths native). Two runs, requests identical except for the
// tested field:
//   runA (control)   : canonical single-source request, as the scripts send it
//   runB (test)      : same bytes + LocalExtraParams field4 = {positionZ:1}
//      (the old videoFxZOrder slot; MeiSheSticker/MeiSheEffect call it positionZ,
//       MeiSheCaption calls the same concept field5 — the plan named field4)
// Output folder: native, created by the exporter as a folder named after the
// request's savePath; the file inside is named after the SOURCE file.
import fs from "node:fs";
import path from "node:path";

import {
  discoverExporter, unaryCall, fieldInt, fieldBytes,
} from "file:///C:/Users/stefa/AppData/Local/hermes/insta360_studio_mcp_pro/src/grpc-client.mjs";
import {
  buildExportParams,
  buildExportHeader,
  buildLocalExtraParams,
  buildLocalImageExportParam,
  buildSourceGroup,
  decodeExportReply,
} from "file:///C:/Users/stefa/AppData/Local/hermes/insta360_studio_mcp_pro/src/exporter.mjs";

const SRC = "C:/Users/stefa/Desktop/Nightsky Luna.jpg";
const ROOT = "C:/Users/stefa/AppData/Local/hermes/cache/scratch/b32native";
fs.mkdirSync(ROOT, { recursive: true });

const { port } = await discoverExporter();
const TS = 1796854400000; // same in both requests: only the tested field differs

function buildRun(withField4) {
  const imageExportParam = buildLocalImageExportParam({
    sourceGroup: buildSourceGroup({ sourceFiles: [SRC] }),
  });
  const exportHeader = buildExportHeader({
    taskId: `b32n-${withField4 ? "b" : "a"}-${TS}`,   // equal length
    savePath: `${ROOT}/${withField4 ? "runb" : "runa"}`, // equal length
  });
  const parts = [fieldInt(1, 5), fieldBytes(3, imageExportParam)];  // JPG_SEQUENCE
  if (withField4) parts.push(fieldBytes(4, fieldInt(1, 1)));        // the tested field
  return buildExportParams({ exportHeader, localExtraParams: Buffer.concat(parts) });
}

function buildHeartBeat(count) { return Buffer.concat([fieldInt(1, count)]); }

async function run(label, withField4) {
  const payload = buildRun(withField4);
  console.log(`\n[${label}] payload ${payload.length} bytes | field4=${withField4}`);
  const reply = decodeExportReply(await unaryCall({ port, path: "/service.Export2.Export2/StartExporting", payload, timeoutMs: 120000 }));
  console.log("   answer:", JSON.stringify(reply));
  const folderName = withField4 ? "runb" : "runa"; // exporter folder == savePath value
  let landed = null;
  for (let i = 1; i <= 20 && !landed; i += 1) {
    try { await unaryCall({ port, path: "/service.Export2.Export2/SendHeartBeatPackage", payload: buildHeartBeat(i), timeoutMs: 15000 }); } catch {}
    const folder = path.join(ROOT, folderName);
    if (fs.existsSync(folder)) {
      const inner = fs.readdirSync(folder).filter((n) => fs.statSync(path.join(folder, n)).isFile());
      if (inner.length > 0) landed = path.join(folder, inner[0]);
    }
    if (!landed) await new Promise((r) => setTimeout(r, 3000));
  }
  console.log(`   landed: ${landed || "NONE"}`);
  if (landed) fs.renameSync(landed, path.join(ROOT, `OUT_${label}.jpg`));
}

await run("A", false);     // control
await run("B", true);      // + field4 {positionZ:1}

const a = path.join(ROOT, "OUT_A.jpg"), b = path.join(ROOT, "OUT_B.jpg");
const fa = fs.existsSync(a) ? fs.readFileSync(a) : null;
const fb = fs.existsSync(b) ? fs.readFileSync(b) : null;
console.log("\n=== verdict ===");
console.log("A:", fa ? fa.length + " bytes" : "none");
console.log("B:", fb ? fb.length + " bytes" : "none");
if (fa && fb) console.log("A vs B:", fa.equals(fb) ? "IDENTICAL -> field4 inert on 6.1.1" : "DIFFERENT -> field4 read");
else console.log("mindestens ein Lauf ohne Datei -> kein Binär-Vergleich möglich");
