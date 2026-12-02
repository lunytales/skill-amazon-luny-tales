import { setTimeout as sleep } from "node:timers/promises";
import { contentId, publicationType } from "../catalog-schema.mjs";

const same = (a, b) => a?.id === b?.id && a?.deleted === b?.deleted;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function createReconciler({ store, inspect, seed = {}, maxAttempts = 6 }) {
  return async (keys) => {
    const validated = new Map();
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const { etag, entries } = await store.load();
      const state = new Map(entries.map((entry) => [entry.key, entry]));
      const updates = [];
      for (const key of keys) {
        const observed = await store.latest(key);
        const old = state.get(key);
        if ((!observed && !old) || (old && old.observado.versionId === (observed?.id ?? null))) continue;

        const tipo = publicationType(key);
        const migration = Object.hasOwn(seed, key) ? seed[key] : undefined;
        const entry = {
          id: contentId(tipo, key), tipo, key, activo: null,
          observado: { versionId: observed?.id ?? null, estado: "retirado" },
          ...(migration && { idsAnteriores: [migration.legacyId] })
        };
        if (observed && !observed.deleted) {
          if (!observed.id || observed.id === "null") throw new Error("AUDIO_VERSIONING_REQUIRED");
          const cached = validated.get(key);
          const inspection = cached?.version === observed.id
            ? cached.inspection
            : await inspect(key, observed, old ? undefined : migration?.title);
          validated.set(key, { version: observed.id, inspection });
          const duplicate = inspection.asset && [...state.values()].some((other) =>
            other.key !== key && other.tipo === tipo && other.activo?.sha256 === inspection.asset.sha256
          );
          if (inspection.asset && !duplicate) {
            entry.activo = {
              ...inspection.asset,
              ...(migration?.art && { portadaKey: migration.art })
            };
            entry.observado.estado = "activo";
          } else {
            if (old?.activo && await store.canKeep(key, observed, old.activo)) entry.activo = old.activo;
            entry.observado.estado = duplicate ? "duplicado" : "rechazado";
            entry.observado.motivo = duplicate ? "DUPLICATE_AUDIO" : inspection.reason;
          }
        }
        state.set(key, entry);
        updates.push({ key, observed, entry });
      }

      if (!updates.length) return;
      const latest = await Promise.all(updates.map(({ key }) => store.latest(key)));
      if (updates.every(({ observed }, index) => same(observed, latest[index]))) {
        const revision = await store.publish([...state.values()].sort(byId), etag);
        if (revision) {
          for (const { entry } of updates) {
            console.log(JSON.stringify({
              event: "catalog_publication", id: entry.id, type: entry.tipo,
              status: entry.observado.estado, reason: entry.observado.motivo, revision
            }));
          }
          return;
        }
      }
      await sleep(Math.min(500, 35 * 2 ** attempt) + Math.random() * 30);
    }
    throw new Error("CATALOG_CONFLICT_RETRY");
  };
}
