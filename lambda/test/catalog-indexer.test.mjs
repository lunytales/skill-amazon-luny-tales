import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { createReconciler } from "../indexer/reconcile.mjs";

const key = (name) => `publicacion/cuentos/${name}.mp3`;
const digest = (content) => createHash("sha256").update(content).digest("hex");

function fakeBucket() {
  let etag = "0";
  let entries = [];
  let conflicts = 0;
  const state = new Map();
  const put = (key, version) => state.set(key, [...(state.get(key) ?? []), version]);
  const store = {
    latest: async (key) => state.get(key)?.at(-1) ?? null,
    canKeep: async (key, ignored, active) => {
      for (const item of [...(state.get(key) ?? [])].reverse()) {
        if (item.deleted) return false;
        if (item.id === active.versionId) return true;
      }
      return false;
    },
    load: async () => ({ etag, entries }),
    publish: async (rows, observed) => {
      if (etag !== observed) {
        conflicts++;
        return null;
      }
      entries = rows;
      etag = String(Number(etag) + 1);
      return etag;
    }
  };
  const reconcile = createReconciler({
    store, inspect: async (_key, version) => version.content
      ? { asset: { versionId: version.id, sha256: digest(version.content) } }
      : { reason: "INVALID_MP3" }
  });
  return { put, reconcile, state: async () => (await store.load()).entries, conflicts: () => conflicts };
}

test("merges two batches of twenty arrivals using a conditional retry", async () => {
  const sim = fakeBucket();
  const keys = Array.from({ length: 20 }, (_, index) => key(`cuento ${index}`));
  for (const name of keys) sim.put(name, { id: "first", content: name });
  await Promise.all([sim.reconcile(keys.slice(0, 10)), sim.reconcile(keys.slice(10))]);
  await sim.reconcile(keys);
  const rows = await sim.state();
  assert.equal(rows.length, 20);
  assert.equal(new Set(rows.map(({ id }) => id)).size, 20);
  assert.ok(sim.conflicts() > 0);
});

test("keeps a published version after an invalid replacement, but never across a delete marker", async () => {
  const sim = fakeBucket();
  const story = key("Un cuento");
  const duplicate = key("Otro nombre");
  sim.put(story, { id: "first", content: "same" });
  await sim.reconcile([story]);
  sim.put(duplicate, { id: "second", content: "same" });
  sim.put(story, { id: "invalid" });
  await sim.reconcile([story, duplicate]);
  let rows = await sim.state();
  assert.equal(rows.find(({ key }) => key === story).activo.versionId, "first");
  assert.equal(rows.find(({ key }) => key === duplicate).observado.estado, "duplicado");
  // The delete and invalid reupload have both happened before deferred events arrive.
  sim.put(story, { id: "delete", deleted: true });
  sim.put(story, { id: "invalid-again" });
  await sim.reconcile([story]);
  rows = await sim.state();
  assert.equal(rows.find(({ key }) => key === story).activo, null);
  sim.put(story, { id: "restored", content: "new" });
  await sim.reconcile([story]);
  assert.equal((await sim.state()).find(({ key }) => key === story).activo.versionId, "restored");
});
