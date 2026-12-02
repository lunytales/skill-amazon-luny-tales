import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout } from "node:timers/promises";
import { createS3AudioUrlProvider } from "../../../lambda/audio-access.mjs";

const bucket = process.env.LUNY_P1_BUCKET;
const endpoint = `https://${bucket}.s3.us-east-2.amazonaws.com`;
const work = await mkdtemp(join(tmpdir(), "lunytales-p1-"));
let invocationMs = 0;
const runtimeMs = [];
const invoke = async (request) => {
  const input = join(work, "request.json");
  const output = join(work, "response.json");
  await writeFile(input, JSON.stringify({ request }), { mode: 0o600 });
  const start = performance.now();
  const result = JSON.parse(execFileSync("aws", [
    "lambda", "invoke", "--region", "us-east-1", "--function-name", "LunyTalesSK-P1",
    "--payload", `fileb://${input}`, "--log-type", "Tail", output, "--output", "json"
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
  invocationMs += performance.now() - start;
  assert.equal(result.FunctionError, undefined);
  const logs = Buffer.from(result.LogResult ?? "", "base64").toString("utf8");
  assert.doesNotMatch(logs, /X-Amz-(?:Signature|Security-Token)|must-not-be-logged/);
  const duration = logs.match(/REPORT[\s\S]*?\bDuration:\s+([0-9.]+)\s+ms/);
  if (duration) runtimeMs.push(Number(duration[1]));
  return JSON.parse(await readFile(output));
};
const ranged = async (url, range) => {
  const response = await fetch(url, { headers: { Range: range }, redirect: "error" });
  const size = (await response.arrayBuffer()).byteLength;
  return { status: response.status, size, contentRange: response.headers.get("content-range"),
    contentType: response.headers.get("content-type") };
};
const objectKey = (signed) => new URL(signed).pathname.split("/").pop();
const play = (payload, behavior) => {
  const directive = payload.response.directives?.[0];
  assert.equal(directive?.type, "AudioPlayer.Play");
  assert.equal(directive.playBehavior, behavior);
  const stream = directive.audioItem.stream;
  const parsed = new URL(stream.url);
  assert.equal(parsed.origin, endpoint);
  assert.ok(parsed.searchParams.get("X-Amz-Signature"));
  assert.match(directive.audioItem.metadata.art.sources[0].url, /^https:/);
  assert.equal(JSON.stringify(JSON.parse(Buffer.from(stream.token, "base64url"))).includes("X-Amz"), false);
  return stream;
};
const voice = (value) => ({ type: "IntentRequest", intent: { name: "ElegirAudioIntent",
  slots: { tipo: { value } } } });

try {
  const blocked = await ranged(`${endpoint}/audio/cuento-uno.mp3`, "bytes=0-63");
  assert.equal(blocked.status, 403);
  const first = play(await invoke(voice("cuento")), "REPLACE_ALL");
  const download = await ranged(first.url, "bytes=0-63");
  assert.equal(download.status, 206);
  assert.equal(download.size, 64);
  assert.match(download.contentRange, /^bytes 0-63\//);
  assert.equal(download.contentType, "audio/mpeg");
  const fullDownload = await fetch(first.url, { redirect: "error" });
  assert.equal(fullDownload.status, 200);
  assert.ok((await fullDownload.arrayBuffer()).byteLength > 64);
  const resumeRange = await ranged(first.url, "bytes=64-127");
  assert.equal(resumeRange.status, 206);
  assert.equal(resumeRange.size, 64);

  const p0Token = Buffer.from(JSON.stringify({ mode: "story", step: "cuento", storyId: "cuento-dos",
    source: "voice", sequenceType: "story_plus_song", trackIndex: 1 })).toString("base64url");
  const next = play(await invoke({type: "AudioPlayer.PlaybackNearlyFinished", token: p0Token}), "ENQUEUE");
  assert.equal(next.expectedPreviousToken, p0Token);
  assert.equal(objectKey(next.url), "m-2.mp3");
  const end = await invoke({ type: "AudioPlayer.PlaybackFinished", token: next.token });
  assert.equal(end.response.outputSpeech, undefined);
  assert.equal(end.response.directives, undefined);

  for (const intentName of ["PlayStoryIntent", "PlayMusicIntent"]) {
    const widget = await invoke({ type: "Alexa.Presentation.APL.UserEvent",
      arguments: [{ action: "launchIntent", intentName, source: "combinedWidget" }] });
    assert.equal(widget.response.outputSpeech, undefined);
    assert.equal(widget.response.reprompt, undefined);
    play(widget, "REPLACE_ALL");
  }
  const music = play(await invoke(voice("música")), "REPLACE_ALL");
  const musicNext = play(await invoke({ type: "AudioPlayer.PlaybackNearlyFinished", token: music.token }), "ENQUEUE");
  assert.notEqual(objectKey(music.url), objectKey(musicNext.url));
  assert.equal(musicNext.expectedPreviousToken, music.token);

  const recordedFailure = await invoke({ type: "AudioPlayer.PlaybackFailed", token: first.token,
    error: { type: "MEDIA_ERROR_INVALID_REQUEST", message: "sentinel?X-Amz-Signature=must-not-be-logged" } });
  assert.equal(recordedFailure.response.outputSpeech, undefined);

  const signer = createS3AudioUrlProvider({ bucket, region: "us-east-2", prefix: "audio/", ttlSeconds: 8 });
  const short = await signer("cuento-uno.mp3");
  assert.equal((await ranged(short, "bytes=0-63")).status, 206);
  await setTimeout(10000);
  assert.equal((await ranged(short, "bytes=64-127")).status, 403);
  assert.equal((await ranged(first.url, "bytes=64-127")).status, 206);

  console.log(JSON.stringify({ anonymous: 403, signed: 200, range: 206, reconnect: 206,
    expiredNewRange: 403, voice: "ok", widgetButtons: 2, legacyToken: "ok", silence: "ok",
    durationIncludesCliMs: Math.round(invocationMs), lambdaReportDurationsMs: runtimeMs, invokes: 8 }));
} catch (error) {
  // Do not emit exception payloads, assertions containing URLs, or temporary response data.
  console.error(`Audio verification failed at ${error.stack?.split("\n")[1]?.trim().replace(/^.*aws-audio\.mjs:/, "line ") ?? "unknown step"}`);
  process.exitCode = 1;
} finally {
  await rm(work, { recursive: true, force: true });
}
