import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ListObjectVersionsCommand } from "@aws-sdk/client-s3";
import { CALENDAR_KEY, compileCalendar } from "../calendar.mjs";
import { catalogView, createCatalogReader } from "../catalog.mjs";
import { contentId, POINTER_KEY, REVISION_PREFIX, verifyManifest } from "../catalog-schema.mjs";
import { createHandler } from "../index.mjs";
import { createReconciler } from "../indexer/reconcile.mjs";
import { createRelocator } from "../indexer/relocate.mjs";
import { decodeToken } from "../playback-session.mjs";
import { selectStory } from "../selection.mjs";

const rules = JSON.parse(readFileSync(new URL("../../infra/p3/calendario.json", import.meta.url)));
const oldRev = "11111111-1111-4111-8111-111111111111";
const newRev = "22222222-2222-4222-8222-222222222222";
const otherRev = "33333333-3333-4333-8333-333333333333";
const eligibility = "44444444-4444-4444-8444-444444444444";
const earlierEligibility = "55555555-5555-4555-8555-555555555555";
const calendar = { versionId: "calendar-a", reglas: rules };
const p3Pointer = (revision, elegibilidad = eligibility) => ({ schemaVersion: 2, revision, elegibilidad });
const p3 = (revision, elegibilidad = eligibility, entradas = []) => ({
  ...p3Pointer(revision, elegibilidad), entradas, calendario: calendar, traslados: []
});
const s3Json = (value, fields = {}) => ({ Body: { transformToString: async () => JSON.stringify(value) }, ...fields });
const storyKey = "publicacion/cuentos/Un regalo de otro mundo.mp3";
const christmasKey = "publicacion/cuentos/navidad/Un regalo de otro mundo.mp3";
const sample = (kind, key, digit, versionId) => ({
  id: contentId(kind, key), tipo: kind, key,
  activo: { versionId, bytes: 500, duracionMs: 34000, sha256: digit.repeat(64), titulo: key.split("/").at(-1) },
  observado: { versionId, estado: "activo" }
});

test("editorial dates cover the local midnight, year crossings, overlaps and both moving rules", () => {
  const schedule = compileCalendar(rules);
  const active = (utc) => new Set(schedule.activeAt(new Date(utc)));
  for (const [outside, inside, end, name] of [
    ["2026-11-15T05:59:59Z", "2026-11-15T06:00:00Z", "2027-01-07T06:00:00Z", "navidad"],
    ["2027-10-01T05:59:59Z", "2027-10-01T06:00:00Z", "2027-11-01T06:00:00Z", "halloween"],
    ["2028-02-01T05:59:59Z", "2028-02-01T06:00:00Z", "2028-02-15T06:00:00Z", "san-valentin"],
    ["2027-03-21T05:59:59Z", "2027-03-21T06:00:00Z", "2027-03-29T06:00:00Z", "pascua"],
    ["2028-04-09T05:59:59Z", "2028-04-09T06:00:00Z", "2028-04-17T06:00:00Z", "pascua"],
    ["2027-11-18T05:59:59Z", "2027-11-18T06:00:00Z", "2027-11-26T06:00:00Z", "accion-de-gracias"],
    ["2028-11-16T05:59:59Z", "2028-11-16T06:00:00Z", "2028-11-24T06:00:00Z", "accion-de-gracias"],
    ["2026-12-26T05:59:59Z", "2026-12-26T06:00:00Z", "2027-01-08T06:00:00Z", "anio-nuevo"]
  ]) {
    assert.equal(active(outside).has(name), false, name);
    assert.equal(active(inside).has(name), true, name);
    assert.equal(active(new Date(Date.parse(end) - 1)).has(name), true, name);
    assert.equal(active(end).has(name), false, name);
  }
  assert.deepEqual(active("2027-01-01T12:00:00Z"), new Set(["generales", "navidad", "anio-nuevo"]));
  assert.deepEqual(active("2027-11-25T12:00:00Z"), new Set(["generales", "navidad", "accion-de-gracias"]));
});

test("new or year-specific seasons are data and ambiguous input is rejected", () => {
  const dates = { id: "especial", regla: { tipo: "fechas-por-anio", ventanas: [
    { inicio: "2028-02-29", finExclusivo: "2028-03-01" }
  ] } };
  const schedule = compileCalendar({ ...rules, temporadas: [...rules.temporadas, dates] });
  assert.ok(schedule.activeAt(new Date("2028-02-29T12:00Z")).includes("especial"));
  assert.ok(!schedule.activeAt(new Date("2029-02-28T12:00Z")).includes("especial"));
  assert.throws(() => compileCalendar({ ...rules, temporadas: [...rules.temporadas, rules.temporadas[0]] }), /INVALID_EDITORIAL/);
  assert.throws(() => compileCalendar({ ...rules, zonaHoraria: "Mars/Base" }), /INVALID_EDITORIAL/);
  assert.throws(() => compileCalendar({ ...rules, temporadas: [{
    id: "especial", regla: { tipo: "fija", inicio: "02-29", finExclusivo: "03-01" }
  }] }), /INVALID_EDITORIAL/);
});

test("the draw is per story and active audio in unknown or closed folders remains indexed", () => {
  const entries = [
    ["generales", "cuento-uno"], ["generales", "cuento-dos"], ["navidad", "cuento-tres"],
    ["anio-nuevo", "cuento-cuatro"], ["otra", "cuento-cinco"]
  ].map(([temporada, id], i) => ({
    ...sample("cuento", `publicacion/cuentos/${temporada}/audio-${i}.mp3`, String(i), "copy"),
    id, temporada
  }));
  const view = catalogView(verifyManifest(p3(newRev, eligibility, entries), newRev));
  const when = new Date("2027-01-01T12:00Z");
  assert.deepEqual([0, 0.25, 0.5, 0.75].map((r) => selectStory(view, when, () => r).id),
    ["cuento-uno", "cuento-dos", "cuento-tres", "cuento-cuatro"]);
  assert.equal(selectStory(view, new Date("2027-01-10T12:00Z"), () => 0.99).id, "cuento-dos");
  assert.ok(view.byId.has("cuento-cinco"));
});

test("cold recovery rejects old or downgraded eligibility, while music and pinned P2 can load", async () => {
  const legacy = { schemaVersion: 1, revision: oldRev };
  let samePolicy = false;
  let unreadablePointer = false;
  const client = { async send(command) {
    if (command instanceof ListObjectVersionsCommand) return { Versions: [
      { Key: POINTER_KEY, VersionId: "latest" }, { Key: POINTER_KEY, VersionId: "legacy" }, { Key: POINTER_KEY, VersionId: "older-p3" }
    ] };
    const { Key, VersionId } = command.input;
    if (Key === POINTER_KEY && !VersionId && !unreadablePointer) return s3Json(p3Pointer(newRev), { VersionId: "latest" });
    if (Key === POINTER_KEY && VersionId === "legacy") return s3Json(legacy);
    const recoveredPolicy = samePolicy ? eligibility : earlierEligibility;
    if (Key === POINTER_KEY && VersionId === "older-p3") return s3Json(p3Pointer(otherRev, recoveredPolicy));
    if (Key === `${REVISION_PREFIX}${oldRev}.json`) return s3Json({ ...legacy, entradas: [] });
    if (Key === `${REVISION_PREFIX}${otherRev}.json`) return s3Json(p3(otherRev, recoveredPolicy));
    throw new Error("UNREADABLE");
  } };
  const reader = () => createCatalogReader({ bucket: "test", client, requireSeasonal: true });
  await assert.rejects(reader()(), /NO_RECOVERABLE_CATALOG/);
  assert.equal((await reader()(undefined, "music")).revision, oldRev);
  assert.equal((await reader()(oldRev)).revision, oldRev);
  samePolicy = true;
  assert.equal((await reader()()).revision, otherRev);
  unreadablePointer = true;
  await assert.rejects(reader()(), /NO_RECOVERABLE_CATALOG/);
});

test("warm fallback cannot use a stale general classification after the pointer changes", async () => {
  let requested = p3Pointer(otherRev, earlierEligibility);
  let broken = false;
  const reader = createCatalogReader({ bucket: "test", requireSeasonal: true, client: { async send(command) {
    if (command instanceof ListObjectVersionsCommand) return { Versions: [] };
    if (command.input.Key === POINTER_KEY) return s3Json(requested, { VersionId: "current", ETag: "checked" });
    if (broken) throw new Error("UNREADABLE");
    return s3Json(p3(requested.revision, requested.elegibilidad));
  } } });
  assert.equal((await reader()).revision, otherRev);
  requested = p3Pointer(newRev);
  broken = true;
  await assert.rejects(reader(), /NO_RECOVERABLE_CATALOG/);
  requested = { schemaVersion: 1, revision: oldRev };
  broken = false;
  await assert.rejects(reader(), /NO_RECOVERABLE_CATALOG/);
});

test("new P3 stories can load the only compatible revision after the first second", async (t) => {
  let elapsed = 0;
  const clocks = [];
  t.mock.method(AbortSignal, "timeout", (ms) => {
    const controller = new AbortController();
    clocks.push({ controller, deadline: elapsed + ms });
    return controller.signal;
  });
  const spend = (ms, signal) => {
    elapsed += ms;
    for (const { controller, deadline } of clocks) {
      if (elapsed >= deadline) controller.abort(new DOMException("Deadline", "TimeoutError"));
    }
    signal.throwIfAborted();
  };
  const story = { ...sample("cuento", christmasKey, "1", "christmas"), temporada: "navidad" };
  const song = sample("musica", "publicacion/musica/Cancion.mp3", "2", "song");
  const calls = [];
  let manifestLatency = 720;
  const client = {
    async send(command, { abortSignal }) {
      const { Key, VersionId } = command.input;
      calls.push([Key, VersionId]);
      if (command instanceof ListObjectVersionsCommand) {
        return { Versions: [{ Key: POINTER_KEY, VersionId: "current" }, { Key: POINTER_KEY, VersionId: "p2" }] };
      }
      if (Key === POINTER_KEY && VersionId === "p2") return s3Json({ schemaVersion: 1, revision: oldRev });
      if (Key === POINTER_KEY) {
        spend(650, abortSignal);
        return s3Json(p3Pointer(newRev), { VersionId: "current" });
      }
      assert.equal(Key, `${REVISION_PREFIX}${newRev}.json`);
      spend(manifestLatency, abortSignal);
      return s3Json(p3(newRev, eligibility, [story, song]));
    }
  };
  for (const request of [
    { type: "IntentRequest", intent: { name: "PlayStoryIntent" } },
    { type: "Alexa.Presentation.APL.UserEvent", arguments: [{ action: "launchIntent", intentName: "PlayStoryIntent" }] }
  ]) {
    calls.length = 0;
    const reader = createCatalogReader({ bucket: "development-fixture", requireSeasonal: true, client });
    const handler = createHandler({
      getCatalog: reader, getAudioUrl: async ({ versionId }) => `https://example.org/${versionId}`,
      now: () => new Date("2026-12-06T12:00Z")
    });
    const { response } = await handler({ request });
    const started = response.directives?.[0].audioItem.stream;
    assert.equal(started?.url, "https://example.org/christmas");
    assert.equal(decodeToken(started.token).rev, newRev);
    if (request.type === "Alexa.Presentation.APL.UserEvent") assert.equal(response.outputSpeech, undefined);
    const next = await handler({ request: { type: "AudioPlayer.PlaybackNearlyFinished", token: started.token } });
    const closing = next.response.directives[0].audioItem.stream;
    assert.equal(closing.expectedPreviousToken, started.token);
    assert.equal(closing.url, "https://example.org/song");
    assert.equal((await handler({ request: { type: "AudioPlayer.PlaybackFinished", token: closing.token } })).response.outputSpeech, undefined);
    assert.deepEqual(calls, [[POINTER_KEY, undefined], [`${REVISION_PREFIX}${newRev}.json`, undefined]]);
  }
  calls.length = 0;
  manifestLatency = 1460;
  const reader = createCatalogReader({ bucket: "development-fixture", requireSeasonal: true, client });
  await assert.rejects(reader(), { catalogPhase: "manifest", catalogReason: "deadline" });
  assert.deepEqual(calls, [[POINTER_KEY, undefined], [`${REVISION_PREFIX}${newRev}.json`, undefined]]);
});

test("a pinned P2 story continues its song after the move and the closed P3 date", async () => {
  const startStory = { request: { type: "IntentRequest", intent: { name: "PlayStoryIntent" } } };
  const story = sample("cuento", storyKey, "1", "original");
  const song = sample("musica", "publicacion/musica/Cancion.mp3", "2", "song");
  const p2View = catalogView({ schemaVersion: 1, revision: oldRev, entradas: [story, song] });
  const p3View = catalogView(p3(newRev, eligibility, [
    { ...story, key: christmasKey, temporada: "navidad", activo: { ...story.activo, versionId: "copy" } }, song
  ]));
  let active = p2View;
  const handler = createHandler({
    getCatalog: async (revision) => revision === oldRev ? p2View : active,
    getAudioUrl: async ({ versionId }) => `https://example.org/${versionId}`,
    now: () => new Date("2027-01-08T12:00Z")
  });
  const initial = (await handler(startStory)).response.directives[0].audioItem.stream;
  active = p3View;
  assert.equal((await handler(startStory)).response.directives, undefined);
  const songReply = (await handler({ request: { type: "AudioPlayer.PlaybackNearlyFinished", token: initial.token } })).response;
  const queued = songReply.directives[0].audioItem.stream;
  assert.equal(decodeToken(queued.token).storyId, story.id);
  assert.equal(decodeToken(queued.token).rev, oldRev);
  assert.equal(queued.url, "https://example.org/song");
  assert.equal(songReply.outputSpeech, undefined);
  const finish = (await handler({ request: { type: "AudioPlayer.PlaybackNearlyFinished", token: queued.token } })).response;
  assert.equal(finish.outputSpeech, undefined);
  assert.equal(finish.directives, undefined);
});

test("relocation commits all changes conditionally and duplicate or late notifications cannot resurrect the source", async () => {
  const original = { ...sample("cuento", storyKey, "1", "original"), idsAnteriores: ["cuento-uno"] };
  let snapshot = { revision: oldRev, schemaVersion: 1, etag: "one", entries: [original] };
  let commits = 0;
  let canCommit = false;
  const objects = new Map([[storyKey, { id: "original" }], [christmasKey, { id: "copy" }], [CALENDAR_KEY, { id: "calendar-a" }]]);
  const store = {
    load: async () => snapshot,
    readCalendar: async () => calendar,
    latest: async (key) => objects.get(key),
    async publish(entries, etag, next) {
      assert.equal(etag, snapshot.etag);
      if (!canCommit) return null;
      commits++;
      snapshot = { ...next, etag: "two", revision: newRev, entries };
      return newRev;
    }
  };
  const inspect = async () => ({ asset: { sha256: original.activo.sha256 } });
  const relocate = createRelocator({ store, inspect });
  const reconcile = createReconciler({ store, inspect });
  const operation = { calendarVersionId: "calendar-a", moves: [{
    from: storyKey, to: christmasKey, id: original.id, sourceVersionId: "original", destinationVersionId: "copy"
  }] };
  await reconcile([christmasKey, CALENDAR_KEY]);
  assert.equal(commits, 0);
  await assert.rejects(relocate(operation), /RELOCATION_POINTER_CONFLICT/);
  assert.equal(snapshot.entries[0].key, storyKey);
  canCommit = true;
  await relocate(operation);
  assert.equal(snapshot.entries.length, 1);
  assert.deepEqual(snapshot.entries[0].idsAnteriores, ["cuento-uno"]);
  assert.equal(snapshot.entries[0].id, original.id);
  assert.equal(snapshot.entries[0].activo.versionId, "copy");
  assert.equal(snapshot.entries[0].temporada, "navidad");
  objects.set(storyKey, { id: "marker", deleted: true });
  await reconcile([storyKey, christmasKey, storyKey, CALENDAR_KEY]);
  assert.equal((await relocate(operation)).alreadyApplied, true);
  assert.equal(commits, 1);
});

test("an invalid update leaves rules in place while one upload to an unknown folder publishes", async () => {
  let snapshot = { ...p3Pointer(newRev), etag: "one", calendario: calendar, traslados: [], entries: [] };
  const key = "publicacion/cuentos/nueva-temporada/Validacion.mp3";
  let currentCalendar = "invalid";
  const validRules = { ...rules, temporadas: [...rules.temporadas, {
    id: "nueva-temporada", regla: { tipo: "fija", inicio: "10-01", finExclusivo: "11-01" }
  }] };
  const reconcile = createReconciler({
    store: {
      load: async () => snapshot,
      latest: async (key) => ({ id: key === CALENDAR_KEY ? currentCalendar : "uploaded-once" }),
      async readCalendar(versionId) {
        if (versionId === "invalid") throw new Error("INVALID_EDITORIAL_CALENDAR");
        return { versionId, reglas: validRules };
      },
      async publish(entries, etag, next) {
        assert.equal(etag, snapshot.etag);
        snapshot = { ...next, etag: "next", entries };
        return otherRev;
      }
    },
    inspect: async () => ({ asset: sample("cuento", key, "3", "uploaded-once").activo })
  });
  await reconcile([CALENDAR_KEY, key]);
  assert.equal(snapshot.calendario.versionId, "calendar-a");
  assert.equal(snapshot.entries[0].observado.estado, "activo");
  assert.equal(snapshot.entries[0].temporada, "nueva-temporada");
  assert.equal(snapshot.elegibilidad, eligibility);
  currentCalendar = "new-season";
  await reconcile([CALENDAR_KEY]);
  assert.equal(snapshot.calendario.versionId, "new-season");
  assert.notEqual(snapshot.elegibilidad, eligibility);
  assert.equal(snapshot.entries[0].activo.versionId, "uploaded-once");
});
