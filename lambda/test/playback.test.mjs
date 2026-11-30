import assert from "node:assert/strict";
import { test } from "node:test";
import { createHandler } from "../index.mjs";

const url = (key) => `https://private.example/audio/${key}?X-Amz-Signature=signed-only-in-directive`;
const send = createHandler({ getAudioUrl: async (key) => url(key) });
const response = async (request, handler = send) => (await handler({ request })).response;
const keyFromUrl = (value) => new URL(value).pathname.split("/").pop();
const play = (result, behavior) => {
  const [directive] = result.directives;
  assert.equal(directive.type, "AudioPlayer.Play");
  assert.equal(directive.playBehavior, behavior);
  assert.ok(directive.audioItem.metadata.art.sources[0].url);
  assert.ok(directive.audioItem.metadata.backgroundImage.sources[0].url);
  return directive.audioItem.stream;
};
const quiet = (result) => {
  assert.equal(result.outputSpeech, undefined);
  assert.equal(result.reprompt, undefined);
  assert.equal(result.directives, undefined);
};
const intent = (value) => ({
  type: "IntentRequest", intent: { name: "ElegirAudioIntent", slots: { tipo: { value } } }
});
const p0FlowId = "a6fee06b-4a23-4210-ac54-92a3b53d580a";
const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");
const decoded = (data) => JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
const nearly = (token) => ({ type: "AudioPlayer.PlaybackNearlyFinished", token });

process.env.ANALYTICS_ENABLED = "false";

test("retains the launch prompt, story association, and silent finish", async () => {
  const launch = await response({ type: "LaunchRequest" });
  assert.match(launch.outputSpeech.ssml, /cuento o música/);
  assert.ok(launch.reprompt);
  const first = play(await response(intent("cuento")), "REPLACE_ALL");
  const storyId = decoded(first.token).storyId;
  assert.equal(keyFromUrl(first.url), `${storyId}.mp3`);
  const closing = play(await response(nearly(first.token)), "ENQUEUE");
  const closings = { "cuento-uno": "m-1.mp3", "cuento-dos": "m-2.mp3", "cuento-tres": "m-3.mp3" };
  assert.equal(keyFromUrl(closing.url), closings[storyId]);
  assert.equal(closing.expectedPreviousToken, first.token);
  assert.doesNotMatch(JSON.stringify(decoded(first.token)), /https|X-Amz/);
  assert.doesNotMatch(JSON.stringify(decoded(closing.token)), /https|X-Amz/);
  quiet(await response(nearly(closing.token)));
  quiet(await response({ type: "AudioPlayer.PlaybackFinished", token: closing.token }));
});

test("keeps both widgets silent at start and retains music chaining and stop", async () => {
  for (const intentName of ["PlayStoryIntent", "PlayMusicIntent"]) {
    const widget = await response({
      type: "Alexa.Presentation.APL.UserEvent",
      arguments: [{ action: "launchIntent", intentName, source: "combinedWidget" }]
    });
    assert.equal(widget.outputSpeech, undefined);
    assert.equal(widget.reprompt, undefined);
    play(widget, "REPLACE_ALL");
  }
  let current = play(await response(intent("música")), "REPLACE_ALL");
  let tracks = 1;
  for (;;) {
    const result = await response(nearly(current.token));
    if (!result.directives) {
      quiet(result);
      quiet(await response({ type: "AudioPlayer.PlaybackFinished", token: current.token }));
      break;
    }
    const next = play(result, "ENQUEUE");
    assert.notEqual(keyFromUrl(next.url), keyFromUrl(current.url));
    assert.equal(next.expectedPreviousToken, current.token);
    current = next;
    assert.ok(++tracks <= 9);
  }
  assert.ok(tracks >= 6);
  const stop = await response({ type: "IntentRequest", intent: { name: "AMAZON.PauseIntent" } });
  assert.equal(stop.directives[0].type, "AudioPlayer.Stop");
});

test("accepts P0 tokens without introducing signed data into successor tokens", async () => {
  const oldStory = encode({ mode: "story", sequenceType: "story_plus_song", step: "cuento",
    source: "voice", storyId: "cuento-dos", flowId: p0FlowId, trackIndex: 1 });
  const closing = play(await response(nearly(oldStory)), "ENQUEUE");
  assert.equal(closing.expectedPreviousToken, oldStory);
  assert.equal(keyFromUrl(closing.url), "m-2.mp3");
  assert.equal(decoded(closing.token).flowId, p0FlowId);

  const oldMusic = encode({ mode: "music", sequenceType: "music_only", source: "widget",
    trackId: "m-3", flowId: p0FlowId, trackIndex: 2, remainingMs: 700000 });
  const track = play(await response(nearly(oldMusic)), "ENQUEUE");
  assert.notEqual(keyFromUrl(track.url), "m-3.mp3");
  assert.equal(track.expectedPreviousToken, oldMusic);
  assert.equal(decoded(track.token).remainingMs, 466282);
});

test("cheap and full playback logs omit URLs, tokens and arbitrary fields", async () => {
  const log = console.log;
  const previous = process.env.ANALYTICS_ENABLED;
  const lines = [];
  console.log = (line) => lines.push(line);
  process.env.ANALYTICS_ENABLED = "true";
  try {
    for (const mode of ["cheap", "full"]) {
      process.env.ANALYTICS_MODE = mode;
      const streamToken = encode({ mode: "story", step: "cuento", source: "voice",
        storyId: "cuento-uno", flowId: p0FlowId });
      quiet(await response({ type: "AudioPlayer.PlaybackFailed", token: streamToken,
        error: { type: "MEDIA_ERROR_INVALID_REQUEST", message: url("cuento-uno.mp3") } }));
    }
    const broken = createHandler({ getAudioUrl: async () => { throw new Error(url("cuento-uno.mp3")); } });
    quiet(await response(intent("cuento"), broken));
  } finally {
    console.log = log;
    process.env.ANALYTICS_ENABLED = previous;
    delete process.env.ANALYTICS_MODE;
  }
  assert.equal(lines.filter((line) => line.includes('"eventName":"playback_failed"')).length, 3);
  for (const line of lines) assert.doesNotMatch(line, /X-Amz|signed-only-in-directive|errorMessage/);
  assert.ok(lines.some((line) => line.includes('"errorType":"URL_SIGNING_FAILED"')));
});
