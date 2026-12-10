// Live probe for the two 6.1.1 thumbnail RPCs (B3.4):
//   SendTimelineRequest — server-streaming, TimelineThumbnailRequest
//   SendCoverRequest    — unary, plain ThumbnailRequest
// Prints what the service answers AND checks every reported path on disk,
// so the answer is verified against the artefact, not against the status code.
//
//   node tests/live-timeline.mjs <media-file> [timeline|cover] [extra-json]
// extra-json for timeline: {"taskType":2,...,"points":[{"frameIndex":100,"frameTimeMs":...,"clipId":N},...]}
// clipId numbers are accepted too (wire type is int64 per the live descriptor) —
// this probe is what measures whether they change the outcome.

import { existsSync, statSync } from "node:fs";
import { discoverThumbnail } from "../src/grpc-client.mjs";
import {
  buildSourceGroup,
  sendCoverRequest,
  sendTimelineRequest,
  ThumbnailRenderType,
  ThumbnailTaskType,
} from "../src/thumbnail.mjs";

const source = process.argv[2];
const mode = process.argv[3] ?? "timeline";
const extra = process.argv[4] ? JSON.parse(process.argv[4]) : {};
if (!source) {
  console.error("usage: node tests/live-timeline.mjs <media-file> [timeline|cover] [extra-json]");
  process.exit(2);
}
if (!existsSync(source)) {
  console.error(`source not on disk: ${source}`);
  process.exit(2);
}

const found = discoverThumbnail();
if (!found) {
  console.error("thumbnail service not running (studio-thumbnail-service.exe)");
  process.exit(3);
}
console.log(`Thumbnail-Service: Port ${found.port} (${found.image ?? "studio-thumbnail-service.exe"})`);

const check = (paths) =>
  paths.map((t) => ({
    path: t.thumbnailPath,
    onDisk: t.thumbnailPath ? existsSync(t.thumbnailPath) : false,
    size: t.thumbnailPath && existsSync(t.thumbnailPath) ? statSync(t.thumbnailPath).size : null,
    frameIndex: t.frameIndex,
    timeStampMs: t.timeStampMs,
  }));

if (mode === "cover") {
  const reqCover = {
    files: [source],
    width: 1280,
    height: 720,
    taskType: ThumbnailTaskType.kFootageCover,
    renderType: ThumbnailRenderType.kDewarp,
    isPanoMedia: true,
    ...extra,
  };
  if (Array.isArray(reqCover.sourceGroup)) reqCover.sourceGroup = buildSourceGroup(reqCover.sourceGroup);
  const reply = await sendCoverRequest({ port: found.port, request: reqCover });
  console.log("SendCoverRequest reply:", JSON.stringify({ id: reply.id, errCode: reply.errCode, errInfo: reply.errInfo }, null, 2));
  console.log("point list:", JSON.stringify(check(reply.thumbnails ?? []), null, 2));
} else {
  const reqTimeline = {
    sourceGroup: buildSourceGroup([source]),
    width: 200,
    height: 200,
    renderType: ThumbnailRenderType.kPlaneSphere,
    taskType: ThumbnailTaskType.kQuickSeekTask,
    isPanoMedia: true,
    points: [
      { frameIndex: 0, frameTimeMs: 0 },
      { frameIndex: 60, frameTimeMs: 1000 },
      { frameIndex: 120, frameTimeMs: 2000 },
    ],
    ...extra,
  };
  if (Array.isArray(reqTimeline.sourceGroup)) reqTimeline.sourceGroup = buildSourceGroup(reqTimeline.sourceGroup);
  const reply = await sendTimelineRequest({ port: found.port, request: reqTimeline });
  console.log(`stream messages: ${reply.length}`);
  for (const r of reply) {
    console.log(`reply id=${r.id} errCode=${r.errCode} errInfo=${r.errInfo ?? ""} — ${JSON.stringify(check(r.thumbnails ?? []))}`);
  }
}
