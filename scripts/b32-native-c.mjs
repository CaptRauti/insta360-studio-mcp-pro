// B3.2 control run C: byte-identical request to run A (control), to prove the
// A/B result is not a coincidence of two identical runs.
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
const { port } = await discoverExporter();
const TS = 1796854400000;

const imageExportParam = buildLocalImageExportParam({
  sourceGroup: buildSourceGroup({ sourceFiles: [SRC] }),
});
const exportHeader = buildExportHeader({
  taskId: `b32n-c-${TS}`,
  savePath: `${ROOT}/runc`,
});
const payload = buildExportParams({
  exportHeader,
  localExtraParams: Buffer.concat([fieldInt(1, 5), fieldBytes(3, imageExportParam)]), // = run A
});

console.log(`payload ${payload.length} bytes | control request`);
const reply = decodeExportReply(await unaryCall({ port, path: "/service.Export2.Export2/StartExporting", payload, timeoutMs: 120000 }));
console.log("   answer:", JSON.stringify(reply));
function buildHeartBeat(count) { return Buffer.concat([fieldInt(1, count)]); }
let landed = null;
for (let i = 1; i <= 20 && !landed; i += 1) {
  try { await unaryCall({ port, path: "/service.Export2.Export2/SendHeartBeatPackage", payload: buildHeartBeat(i), timeoutMs: 15000 }); } catch {}
  const folder = path.join(ROOT, "runc");
  if (fs.existsSync(folder)) {
    const inner = fs.readdirSync(folder).filter((n) => fs.statSync(path.join(folder, n)).isFile());
    if (inner.length > 0) landed = path.join(folder, inner[0]);
  }
  if (!landed) await new Promise((r) => setTimeout(r, 3000));
}
console.log("   landed:", landed || "NONE");
if (landed) fs.renameSync(landed, path.join(ROOT, "OUT_C.jpg"));

const a = fs.readFileSync(path.join(ROOT, "OUT_A.jpg"));
const b = fs.existsSync(path.join(ROOT, "OUT_B.jpg")) ? fs.readFileSync(path.join(ROOT, "OUT_B.jpg")) : null;
const c = fs.existsSync(path.join(ROOT, "OUT_C.jpg")) ? fs.readFileSync(path.join(ROOT, "OUT_C.jpg")) : null;
console.log("\n=== verdict ===");
if (!b || !c) { console.log("missing artifact -> no comparison"); process.exit(0); }
console.log("A vs C (identical requests, determinism):", a.equals(c) ? "IDENTICAL" : "DIFFERENT");
console.log("A vs B (B has field4 {positionZ:1}):      ", a.equals(b) ? "IDENTICAL -> field4 inert" : "DIFFERENT -> field4 read");
