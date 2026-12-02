import assert from "node:assert/strict";
import { test } from "node:test";
import { createHandler } from "../index.mjs";
import { decodeToken, encodeToken } from "../playback-session.mjs";

const legacyRevision = "38113453-65cb-4ad1-9839-6582cff41b91";
const nearly = (token) => ({ request: { type: "AudioPlayer.PlaybackNearlyFinished", token } });
const music = (id) => ({ kind: "musica", key: `publicacion/musica/${id}.mp3`, versionId: `live-${id}` });
const send = createHandler({
  legacyRevision,
  getCatalog: async (revision) => {
    assert.equal(revision, legacyRevision);
    return { byId: { get: music } };
  },
  getAudioUrl: async (asset) => `https://private.example/${asset.key}?versionId=${asset.versionId}`
});
const read = (result) => result.response.directives?.[0];

test("a story already started in P0 still queues its original song with a P0-readable token", async () => {
  const old = encodeToken({ mode: "story", step: "cuento", storyId: "cuento-dos", trackIndex: 1, playbackId: "previous" });
  const result = await send(nearly(old));
  const directive = read(result);
  assert.equal(directive.playBehavior, "ENQUEUE");
  assert.equal(result.response.outputSpeech, undefined);
  const stream = directive.audioItem.stream;
  assert.equal(stream.expectedPreviousToken, old);
  assert.match(stream.url, /m-2\.mp3\?versionId=live-m-2$/);
  assert.deepEqual(decodeToken(stream.token), {
    mode: "story", step: "cancion", storyId: "cuento-dos", trackIndex: 2, trackId: "m-2",
    playbackId: decodeToken(stream.token).playbackId, parentPlaybackId: "previous"
  });
  assert.equal(read(await send(nearly(stream.token))), undefined);
});

test("music started in P0 preserves its current position and remaining time, then ends in silence", async () => {
  const old = encodeToken({ mode: "music", trackId: "m-1", trackIndex: 4, remainingMs: 228912 });
  const stream = read(await send(nearly(old))).audioItem.stream;
  const next = decodeToken(stream.token);
  assert.equal(stream.expectedPreviousToken, old);
  assert.notEqual(next.trackId, "m-1");
  assert.equal(next.trackIndex, 5);
  assert.equal(next.remainingMs, 1);
  assert.equal(next.v, undefined);
  const ending = (await send(nearly(stream.token))).response;
  assert.deepEqual(ending, { shouldEndSession: true });
});
