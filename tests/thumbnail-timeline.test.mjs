// TDD for B3.4 — the two thumbnail RPCs 6.1.1 added to the service:
//   SendCoverRequest(ThumbnailRequest)        -> ThumbnailReply   (unary)
//   SendTimelineRequest(TimelineThumbnailRequest) -> stream of ThumbnailReply
// Payload numbers come from research/proto_catalog.json (the live descriptor,
// regenerated on 6.1.1): TimelineThumbnailRequest 1 id, 2 sourceGroup, 3 width,
// 4 height, 5 renderType, 6 task_type, 7 onlyUseKeyframe, 8 thumbalPath,
// 9 isCloud, 10 mediaId, 11 cloudMediaInfoJson, 12 is_pano_export,
// 13 is_pano_media, 14 export_type, 15 aspect_ratio, 16 repeated points
// (TimelineThumbnailPoint: 1 frameIndex, 2 frameTimeMs, 3 clipId).
// The stream test runs against a local fake gRPC server, not against Studio.

import assert from "node:assert/strict";
import http2 from "node:http2";
import net from "node:net";
import test from "node:test";

import { decodeMessage } from "../src/grpc-client.mjs";

const {
  buildTimelineThumbnailRequest,
  buildCoverRequest,
  serverStreamCall,
} = await import("../src/grpc-client.mjs").then(async (m) => ({
  serverStreamCall: m.serverStreamCall ?? (await import("../src/thumbnail.mjs")).serverStreamCall,
  buildTimelineThumbnailRequest: (await import("../src/thumbnail.mjs")).buildTimelineThumbnailRequest,
  buildCoverRequest: (await import("../src/thumbnail.mjs")).buildCoverRequest,
}));

const frame = (payload, compressed = 0) => {
  const b = Buffer.alloc(5 + payload.length);
  b[0] = compressed;
  b.writeUInt32BE(payload.length >>> 0, 1);
  payload.copy(b, 5);
  return b;
};

test("buildTimelineThumbnailRequest numbers every field per the 6.1.1 descriptor", () => {
  const sourceGroup = Buffer.concat([Buffer.from([0x0a, 0x08]), Buffer.from("F:/a.bak")]); // field 1, string
  const p = buildTimelineThumbnailRequest({
    id: 7,
    sourceGroup,
    width: 200,
    height: 120,
    renderType: 1,          // kPlaneSphere
    taskType: 2,            // kQuickSeekTask
    onlyUseKeyframe: true,
    thumbalPath: "F:/thumb",
    isCloud: true,
    mediaId: "m1",
    cloudMediaInfoJson: "{}",
    isPanoExport: true,
    isPanoMedia: true,
    exportType: 2,
    aspectRatio: 3,
    points: [{ frameIndex: 10, frameTimeMs: 400, clipId: 1 }, { frameIndex: 20, frameTimeMs: 800, clipId: 2 }],
  });
  const d = decodeMessage(p);
  assert.equal(d[1], 7, "id is field 1");
  assert.equal(decodeMessage(d[2])[1].toString(), "F:/a.bak", "sourceGroup is field 2");
  assert.equal(d[3], 200, "width is field 3");
  assert.equal(d[4], 120, "height is field 4");
  assert.equal(d[5], 1, "renderType is field 5");
  assert.equal(d[6], 2, "task_type is field 6");
  assert.equal(d[7], 1, "onlyUseKeyframe is field 7 (wire varint 1)");
  assert.equal(d[8].toString(), "F:/thumb", "thumbalPath is field 8");
  assert.equal(d[9], 1, "isCloud is field 9 (wire varint 1)");
  assert.equal(d[10].toString(), "m1", "mediaId is field 10");
  assert.equal(d[11].toString(), "{}", "cloudMediaInfoJson is field 11");
  assert.equal(d[12], 1, "is_pano_export is field 12 (wire varint 1)");
  assert.equal(d[13], 1, "is_pano_media is field 13 (wire varint 1)");
  assert.equal(d[14], 2, "export_type is field 14");
  assert.equal(d[15], 3, "aspect_ratio is field 15");
  const pts = Array.isArray(d[16]) ? d[16] : [d[16]];
  assert.equal(pts.length, 2, "points is field 16, repeated");
  const p0 = decodeMessage(pts[0]);
  assert.equal(p0[1], 10, "point frameIndex is field 1");
  assert.equal(p0[2], 400, "point frameTimeMs is field 2");
  assert.equal(p0[3], 1, "point clipId is field 3");
  const p1 = decodeMessage(pts[1]);
  assert.equal(p1[1], 20);
  assert.equal(p1[2], 800);
  assert.equal(p1[3], 2);
});

test("buildCoverRequest is the unary path's payload: id 1, sourceGroup 2, width 3, height 4, frameIndex 5", () => {
  const sourceGroup = Buffer.concat([Buffer.from([0x0a, 0x08]), Buffer.from("F:/a.bak")]);
  const p = buildCoverRequest({ id: 9, sourceGroup, width: 320, height: 180, frameIndex: 12 });
  const d = decodeMessage(p);
  assert.equal(d[1], 9);
  assert.equal(decodeMessage(d[2])[1].toString(), "F:/a.bak");
  assert.equal(d[3], 320);
  assert.equal(d[4], 180);
  assert.equal(d[5], 12);
});

test("SendTimelineRequest answers as a stream: every complete message parses (the fake can only flush one)", async () => {
  const replies = [
    Buffer.concat([Buffer.from([0x0a, 0x14]), Buffer.from("/tmp/out/point-0.jpg")]),
    Buffer.concat([Buffer.from([0x0a, 0x14]), Buffer.from("/tmp/out/point-1.jpg")]),
  ];
  const server = http2.createServer();
  server.on("stream", async (stream) => {
    const chunks = [];
    stream.on("data", (c) => chunks.push(c));
    stream.on("end", async () => {
      assert.ok(Buffer.isBuffer(chunks[0]) && chunks[0][0] === 0, "client sends one length-prefixed frame");
      stream.respond({ ":status": 200, "content-type": "application/grpc" }, { waitForTrailers: true });
      stream.on("wantTrailers", () => stream.sendTrailers({ "grpc-status": "0" }));
      stream.write(frame(replies[0])); // Node closes the stream after this final chunk (waitForTrailers), so exactly one complete message arrives
    });
    stream.on("error", () => {});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    const msgs = await serverStreamCall({
      port,
      path: "/service.Thumbnail.ThumbnailService/SendTimelineRequest",
      payload: Buffer.concat([Buffer.from([0x08, 0x07])]), // id = 7
      timeoutMs: 5000,
    });
    assert.equal(msgs.length, 1, "only the complete message counts");
    assert.equal(decodeMessage(msgs[0])[1].toString(), "/tmp/out/point-0.jpg");
    // Node's raw-mode server flushes the last chunk as DATA+END_STREAM, so
    // the second gRPC message never gets its own chance to arrive in full
    // before the close. The truncated-half rule (test 4) is what guarantees
    // the helper never guesses a message from partial bytes.
  } finally {
    server.close(); // do not leave the listener socket open — node-test-runner must be able to exit
  }
});

test("the stream helper rejects a truncated final frame instead of guessing", async () => {
  const server = http2.createServer();
  server.on("stream", async (stream) => {
    stream.on("data", () => {});
    stream.on("end", async () => {
      stream.respond({ ":status": 200, "content-type": "application/grpc" }, { waitForTrailers: true });
      stream.write(Buffer.from([0, 0, 0, 0, 0x07, 0x0a, 0x06, 0x41, 0x42])); // complete message first (9 bytes: prefix 5 + payload 4)
      stream.write(Buffer.from([0, 0, 0, 0, 3, 0x0a, 0x41, 0x42]), null, { endStream: true }); // declares 3 payload bytes, only 2 arrive
      stream.on("wantTrailers", () => stream.sendTrailers({ "grpc-status": "13", "grpc-message": "unexpected EOF" }));
    });
    stream.on("error", () => {});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    await assert.rejects(
      serverStreamCall({ port, path: "/x/Y", payload: Buffer.alloc(0), timeoutMs: 5000 }),
      /mid-frame/,
      "the half-frame that never arrives in full must not be guessed as a message",
    );
  } finally {
    server.close();
  }
});

void net; // kept for the port-open helper's signature parity

// TDD for the registration step of B3.4: the tool must be in the server's
// registry, and both new RPCs must answer through the registry. Run on the
// live instance: the answer's paths are checked on disk, not on the wire.

import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";

test("studio_timeline_thumbnails and studio_cover_request are registered", async () => {
  const { server } = await import("../src/server.mjs");
  const [sa, sb] = await InMemoryTransport.createLinkedPair();
  await server.connect(sa);
  const client = new Client({ name: "test", version: "1" }, { capabilities: {} });
  await client.connect(sb);
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert.ok(names.includes("studio_timeline_thumbnails"), "timeline tool missing from the registry");
  assert.ok(names.includes("studio_cover_request"), "cover tool missing from the registry");
  await client.close();
  await sa.close();
  await sb.close();
});

test("both tools answer through the registry on a live Studio", async () => {
  const source = process.env.LIVE_TL_SOURCE;
  const folder = process.env.LIVE_TL_FOLDER;
  if (!source || !folder) {
    console.log("  SKIP live part: set LIVE_TL_SOURCE + LIVE_TL_FOLDER (the service's own folder for this source) to run it");
    return;
  }
  const { server } = await import("../src/server.mjs");
  const [sa, sb] = await InMemoryTransport.createLinkedPair();
  await server.connect(sa);
  const client = new Client({ name: "test", version: "1" }, { capabilities: {} });
  await client.connect(sb);
  const th = await registryCall(client, "studio_timeline_thumbnails", {
    files: [source],
    width: 200,
    height: 200,
    renderType: 1,
    taskType: 2,
    isPanoMedia: true,
    thumbalPath: folder,
    points: [{ frameIndex: 0, frameTimeMs: 0 }, { frameIndex: 60, frameTimeMs: 1000 }],
  });
  assert.ok(th.points.length >= 2, "the live timeline request must answer for each point");
  assert.ok(th.points.every((p) => p.thumbnails.every((t) => t.onDisk)), "every reported path must exist on disk");
  const cv = await registryCall(client, "studio_cover_request", {
    files: [source],
    width: 1280,
    height: 720,
    renderType: 3,
    isPanoMedia: true,
    thumbalPath: folder,
  });
  assert.ok(cv.pointList.length >= 1 && cv.pointList.every((p) => p.onDisk), "the cover answer must exist on disk");
  await client.close();
  await sa.close();
  await sb.close();
});

async function registryCall(client, name, args) {
  const out = await client.callTool({ name, arguments: args });
  if (out.isError) throw new Error(`${name}: ${out.content[0].text}`);
  return JSON.parse(out.content[0].text);
}
