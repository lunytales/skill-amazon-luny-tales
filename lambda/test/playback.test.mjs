import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogView } from "../catalog.mjs";
import { contentId } from "../catalog-schema.mjs";
import { createHandler } from "../index.mjs";
import { decodeToken, encodeToken } from "../playback-session.mjs";

const revision = "38113453-65cb-4ad1-9839-6582cff41b91";
const entrada = (tipo, index) => {
  const prefix = tipo === "cuento" ? "cuentos" : "musica";
  const key = `publicacion/${prefix}/Audio número ${index}.mp3`;
  return {
    id: contentId(tipo, key), tipo, key, idsAnteriores: [`p1-${tipo}-${index}`],
    activo: { titulo: "Audio nuevo", versionId: `version-${index}`, duracionMs: 40000 }
  };
};
const fixture = (songs = 25, stories = 2) => catalogView({
  revision, entradas: [
    ...Array.from({ length: stories }, (_, i) => entrada("cuento", i)),
    ...Array.from({ length: songs }, (_, i) => entrada("musica", i))
  ]
});
const view = fixture();
const url = (asset) => `https://private.example/${encodeURI(asset.key)}?X-Amz-Signature=only-the-directive`;
const send = createHandler({
  getAudioUrl: async (asset) => url(asset),
  getCatalog: async (requested) => {
    if (requested) assert.equal(requested, revision);
    return view;
  }
});
const response = async (request, handler = send) => (await handler({ request })).response;
const play = (result, behavior) => {
  const [directive] = result.directives;
  assert.equal(directive.type, "AudioPlayer.Play");
  assert.equal(directive.playBehavior, behavior);
  assert.ok(directive.audioItem.metadata.art.sources[0].url);
  const stream = directive.audioItem.stream;
  assert.ok(stream.token.length <= 1024);
  assert.doesNotMatch(JSON.stringify(decodeToken(stream.token)), /https|X-Amz/);
  return stream;
};
const quiet = (result) => {
  assert.equal(result.outputSpeech, undefined);
  assert.equal(result.reprompt, undefined);
  assert.equal(result.directives, undefined);
};
const intent = (value) => ({
  type: "IntentRequest", intent: { name: "ElegirAudioIntent", slots: { tipo: { value } } }
});
const nearly = (token) => ({ type: "AudioPlayer.PlaybackNearlyFinished", token });
process.env.ANALYTICS_ENABLED = "false";

test("starts a dynamic story, then queues exactly one song from the pinned revision", async () => {
  const open = await response({ type: "LaunchRequest" });
  assert.match(open.outputSpeech.ssml, /cuento o música/);
  const story = play(await response(intent("cuento")), "REPLACE_ALL");
  assert.ok(view.byId.has(decodeToken(story.token).storyId));
  const closing = play(await response(nearly(story.token)), "ENQUEUE");
  assert.equal(closing.expectedPreviousToken, story.token);
  assert.equal(play(await response(nearly(story.token)), "ENQUEUE").token, closing.token);
  assert.equal(view.byId.get(decodeToken(closing.token).trackId).kind, "musica");
  quiet(await response(nearly(closing.token)));
  quiet(await response({ type: "AudioPlayer.PlaybackFinished", token: closing.token }));
});

test("plays each of 25 tracks exactly once with bounded tokens and silent finish", async () => {
  let current = play(await response(intent("música")), "REPLACE_ALL");
  const played = new Set([decodeToken(current.token).trackId]);
  while (played.size < view.music.length) {
    const next = play(await response(nearly(current.token)), "ENQUEUE");
    assert.equal(next.expectedPreviousToken, current.token);
    const id = decodeToken(next.token).trackId;
    assert.ok(!played.has(id));
    played.add(id);
    current = next;
  }
  assert.deepEqual(played, new Set(view.music.map(({ id }) => id)));
  quiet(await response(nearly(current.token)));
  quiet(await response({ type: "AudioPlayer.PlaybackFinished", token: current.token }));
});

test("continues tokens using legacy ids and keeps widget and pause entry points", async () => {
  const token = encodeToken({
    mode: "story", step: "cuento", storyId: "p1-cuento-0",
    source: "voice", flowId: "a6fee06b-4a23-4210-ac54-92a3b53d580a"
  });
  const next = play(await response(nearly(token)), "ENQUEUE");
  assert.equal(next.expectedPreviousToken, token);
  assert.equal(decodeToken(next.token).storyId, view.stories[0].id);
  for (const intentName of ["PlayStoryIntent", "PlayMusicIntent"]) {
    const widget = await response({ type: "Alexa.Presentation.APL.UserEvent",
      arguments: [{ action: "launchIntent", intentName, source: "combinedWidget" }] });
    assert.equal(widget.outputSpeech, undefined);
    play(widget, "REPLACE_ALL");
  }
  const stop = await response({ type: "IntentRequest", intent: { name: "AMAZON.PauseIntent" } });
  assert.equal(stop.directives[0].type, "AudioPlayer.Stop");
});

test("handles empty and one-track catalogs without extra directives", async () => {
  const empty = createHandler({ getCatalog: async () => fixture(0, 0), getAudioUrl: async () => assert.fail() });
  quiet(await response(intent("música"), empty));
  quiet(await response(intent("cuento"), empty));
  const one = createHandler({ getCatalog: async () => fixture(1, 0), getAudioUrl: async (asset) => url(asset) });
  const first = play(await response(intent("música"), one), "REPLACE_ALL");
  quiet(await response(nearly(first.token), one));
});

test("records failures with a new catalog id and keeps signatures out of telemetry", async () => {
  const log = console.log;
  const lines = [];
  console.log = (line) => lines.push(line);
  process.env.ANALYTICS_ENABLED = "true";
  try {
    const stream = play(await response(intent("cuento")), "REPLACE_ALL");
    quiet(await response({ type: "AudioPlayer.PlaybackFailed", token: stream.token,
      error: { type: "MEDIA_ERROR_INVALID_REQUEST", message: stream.url } }));
    const broken = createHandler({ getCatalog: async () => view, getAudioUrl: async () => { throw new Error(stream.url); } });
    quiet(await response(intent("cuento"), broken));
    const failures = lines.map((line) => JSON.parse(line.slice("ANALYTICS_EVENT ".length)))
      .filter((entry) => entry.eventName === "playback_failed");
    assert.equal(failures.length, 2);
    assert.equal(failures[0].contentId, decodeToken(stream.token).storyId);
    assert.equal(failures[0].revision, revision);
    assert.equal(failures[1].errorType, "URL_SIGNING_FAILED");
    for (const line of lines) assert.doesNotMatch(line, /X-Amz|only-the-directive/);
  } finally {
    console.log = log;
    process.env.ANALYTICS_ENABLED = "false";
  }
});

test("a real catalog failure still closes silently and records only its diagnostic codes", async (t) => {
  const lines = [];
  t.mock.method(console, "log", (line) => lines.push(line));
  const error = Object.assign(new Error("https://private.example/internal?X-Amz-Signature=private"), {
    catalogPhase: "manifest", catalogReason: "deadline"
  });
  const handler = createHandler({
    getCatalog: async () => { throw error; },
    getAudioUrl: async () => assert.fail("Unavailable catalog cannot sign a URL")
  });
  process.env.ANALYTICS_ENABLED = "true";
  try {
    quiet(await response(intent("cuento"), handler));
    const events = lines.map((line) => JSON.parse(line.slice("ANALYTICS_EVENT ".length)));
    assert.deepEqual(events.map(({ eventName }) => eventName), ["choice_selected", "catalog_unavailable"]);
    const { source, catalogPhase, catalogReason } = events[1];
    assert.deepEqual([source, catalogPhase, catalogReason], ["voice", "manifest", "deadline"]);
    assert.doesNotMatch(lines.join("\n"), /private|X-Amz/);
  } finally {
    process.env.ANALYTICS_ENABLED = "false";
  }
});
