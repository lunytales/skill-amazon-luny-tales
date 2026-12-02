import { setTimeout as sleep } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { CALENDAR_KEY, compileCalendar } from "../calendar.mjs";
import { contentId, publicationAddress } from "../catalog-schema.mjs";

const same = (a, b) => a?.id === b?.id && a?.deleted === b?.deleted;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function createReconciler({ store, inspect, seed = {}, maxAttempts = 6 }) {
  return async (keys) => {
    const validated = new Map();
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const snapshot = await store.load();
      const { etag, entries } = snapshot;
      const seasonal = snapshot.schemaVersion === 2;
      const retiredKeys = new Set(snapshot.traslados?.map(({ origen }) => origen));
      let calendario = snapshot.calendario;
      let calendarVersion;
      if (seasonal && keys.includes(CALENDAR_KEY)) {
        calendarVersion = await store.latest(CALENDAR_KEY);
        if (!calendarVersion?.id || calendarVersion.deleted || calendarVersion.id === "null") {
          console.log(JSON.stringify({ event: "editorial_calendar", status: "rechazado", reason: "CALENDAR_MISSING" }));
        } else if (calendarVersion.id !== calendario.versionId) {
          try {
            calendario = await store.readCalendar(calendarVersion.id);
          } catch (error) {
            if (error.message !== "INVALID_EDITORIAL_CALENDAR") throw error;
            console.log(JSON.stringify({ event: "editorial_calendar", status: "rechazado", reason: error.message }));
          }
        }
      }
      const calendarChanged = calendario !== snapshot.calendario;
      const seasons = seasonal ? compileCalendar(calendario.reglas) : null;
      const state = new Map(entries.map((entry) => [entry.key, entry]));
      const updates = [];
      for (const key of keys) {
        const address = publicationAddress(key);
        if (!address || (!seasonal && address.nested) || retiredKeys.has(key)) continue;
        const observed = await store.latest(key);
        const old = state.get(key);
        if ((!observed && !old) || (old && old.observado.versionId === (observed?.id ?? null))) continue;

        const { type: tipo, season: temporada } = address;
        const migration = Object.hasOwn(seed, key) ? seed[key] : undefined;
        const entry = {
          id: old?.id ?? (seasonal && tipo === "cuento" ? `cuento-${randomUUID()}` : contentId(tipo, key)),
          tipo, key, activo: null,
          ...(seasonal && tipo === "cuento" && { temporada }),
          observado: { versionId: observed?.id ?? null, estado: "retirado" },
          ...((old?.idsAnteriores || migration) && { idsAnteriores: old?.idsAnteriores ?? [migration.legacyId] })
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
              ...((old?.activo?.portadaKey || migration?.art) && { portadaKey: old?.activo?.portadaKey ?? migration.art })
            };
            entry.observado.estado = "activo";
          } else {
            if (old?.activo && await store.canKeep(key, observed, old.activo)) entry.activo = old.activo;
            entry.observado.estado = duplicate ? "duplicado" : "rechazado";
            entry.observado.motivo = duplicate ? "DUPLICATE_AUDIO" : inspection.reason;
          }
        }
        state.set(key, entry);
        updates.push({ key, observed, entry, removedStory: tipo === "cuento" && old?.activo && !entry.activo });
      }

      if (!updates.length && !calendarChanged) return;
      const latest = await Promise.all(updates.map(({ key }) => store.latest(key)));
      const calendarCurrent = !calendarChanged || same(calendarVersion, await store.latest(CALENDAR_KEY));
      if (calendarCurrent && updates.every(({ observed }, index) => same(observed, latest[index]))) {
        const elegibilidad = calendarChanged || updates.some(({ removedStory }) => removedStory)
          ? randomUUID() : snapshot.elegibilidad;
        const revision = await store.publish([...state.values()].sort(byId), etag, { ...snapshot, calendario, elegibilidad });
        if (revision) {
          if (calendarChanged) console.log(JSON.stringify({ event: "editorial_calendar", status: "activo", revision }));
          for (const { entry } of updates) {
            console.log(JSON.stringify({
              event: "catalog_publication", id: entry.id, type: entry.tipo,
              status: entry.observado.estado, reason: entry.observado.motivo, revision,
              ...(entry.activo && entry.temporada && !seasons.has(entry.temporada) && { eligibility: "UNKNOWN_SEASON" })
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
