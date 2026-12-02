import { randomUUID } from "node:crypto";
import { CALENDAR_KEY, compileCalendar } from "../calendar.mjs";
import { CONTENT_ID, publicationAddress } from "../catalog-schema.mjs";

const assert = (value, error = "INVALID_STORY_RELOCATION") => {
  if (!value) throw new Error(error);
};

export function createRelocator({ store, inspect }) {
  return async ({ moves, calendarVersionId }) => {
    assert(Array.isArray(moves) && moves.length && typeof calendarVersionId === "string");
    const allKeys = new Set();
    for (const move of moves) {
      assert(publicationAddress(move?.from)?.type === "cuento" && publicationAddress(move?.to)?.type === "cuento"
        && publicationAddress(move.to).nested && move.from !== move.to && CONTENT_ID.test(move.id ?? "")
        && typeof move.sourceVersionId === "string" && typeof move.destinationVersionId === "string"
        && !allKeys.has(move.from) && !allKeys.has(move.to));
      allKeys.add(move.from).add(move.to);
    }

    const snapshot = await store.load();
    assert(snapshot.etag, "PUBLISHED_CATALOG_REQUIRED");
    const entries = new Map(snapshot.entries.map((entry) => [entry.key, entry]));
    const history = new Map(snapshot.traslados?.map((move) => [move.origen, move]));
    if (moves.every(({ from, to, id }) => history.get(from)?.destino === to && entries.get(to)?.id === id)) {
      return { revision: snapshot.revision, alreadyApplied: true };
    }
    const calendario = snapshot.calendario ?? await store.readCalendar(calendarVersionId);
    assert(calendario.versionId === calendarVersionId && (await store.latest(CALENDAR_KEY))?.id === calendarVersionId,
      "CALENDAR_VERSION_CONFLICT");
    const seasons = compileCalendar(calendario.reglas);

    for (const { from, to, id, sourceVersionId, destinationVersionId } of moves) {
      const source = entries.get(from);
      const target = entries.get(to);
      const season = publicationAddress(to).season;
      assert(source?.id === id && source.activo?.versionId === sourceVersionId && seasons.has(season)
        && !history.has(from) && !history.has(to) && (!target || (!target.activo && target.observado.estado === "duplicado")),
      "RELOCATION_SOURCE_OR_DESTINATION_CONFLICT");
      const observed = await store.latest(to);
      assert(observed?.id === destinationVersionId && !observed.deleted, "RELOCATION_COPY_CHANGED");
      const inspection = await inspect(to, observed, source.activo.titulo);
      assert(inspection.asset?.sha256 === source.activo.sha256, "RELOCATION_COPY_CONTENT_MISMATCH");
      entries.delete(from);
      entries.set(to, {
        ...source, key: to, temporada: season,
        activo: { ...source.activo, versionId: destinationVersionId },
        observado: { versionId: destinationVersionId, estado: "activo" }
      });
      history.set(from, { origen: from, destino: to, id });
    }

    const checks = await Promise.all([
      store.latest(CALENDAR_KEY),
      ...moves.flatMap(({ from, to }) => [store.latest(from), store.latest(to)])
    ]);
    assert(checks.every((value) => value && !value.deleted), "RELOCATION_OBJECT_CHANGED");
    assert(checks[0].id === calendarVersionId && moves.every(({ sourceVersionId, destinationVersionId }, i) =>
      checks[i * 2 + 1].id === sourceVersionId && checks[i * 2 + 2].id === destinationVersionId), "RELOCATION_OBJECT_CHANGED");

    const projected = [...entries.values()].map((entry) => entry.tipo === "cuento"
      ? { ...entry, temporada: publicationAddress(entry.key).season } : entry);
    projected.sort((a, b) => a.id.localeCompare(b.id, "en"));
    const revision = await store.publish(projected, snapshot.etag, {
      schemaVersion: 2, elegibilidad: randomUUID(), calendario, traslados: [...history.values()]
    });
    assert(revision, "RELOCATION_POINTER_CONFLICT");
    return { revision, moved: moves.length };
  };
}
