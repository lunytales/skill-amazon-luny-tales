import { GetObjectCommand, ListObjectVersionsCommand, S3Client } from "@aws-sdk/client-s3";
import { compileCalendar, GENERAL } from "./calendar.mjs";
import { POINTER_KEY, REVISION_PREFIX, REVISION_ID, verifyManifest, verifyPointer } from "./catalog-schema.mjs";

const VISUAL_BASE = "https://luma-tales-audio.s3.us-east-2.amazonaws.com/visuals/audio";
const CATALOG_READ_MS = 2100;
const CURRENT_READ_MS = 1000;
const RECOVERY_READ_MS = 1100;
export const MUSIC_ART = `${VISUAL_BASE}/music.jpg`;
export const SHARED_BACKGROUND_IMAGE = `${VISUAL_BASE}/bg.jpg`;

export function catalogFailureReason(error, signal) {
  if (error?.catalogReason) return error.catalogReason;
  if (signal?.aborted || ["AbortError", "TimeoutError"].includes(error?.name)) return "deadline";
  const status = error?.$metadata?.httpStatusCode;
  if (status === 403 || error?.name === "AccessDenied") return "access_denied";
  if (status === 404 || ["NoSuchKey", "NoSuchVersion"].includes(error?.name)) return "not_found";
  if (error instanceof SyntaxError || /^(INVALID_|DUPLICATE_CATALOG_|CATALOG_POINTER_MISMATCH$|SEASONAL_CATALOG_REQUIRED$)/.test(error?.message ?? "")) {
    return "invalid_catalog";
  }
  return "other";
}

export function catalogView(manifest) {
  const stories = [];
  const music = [];
  const byId = new Map();
  const bySeason = new Map();
  for (const entry of manifest.entradas) {
    if (!entry.activo) continue;
    const { titulo, versionId, portadaKey, duracionMs, sha256 } = entry.activo;
    const asset = {
      id: entry.id, kind: entry.tipo, key: entry.key, versionId, sha256,
      title: titulo, durationMs: duracionMs,
      artUrl: portadaKey ? `${VISUAL_BASE}/${portadaKey}` : entry.tipo === "cuento" ? SHARED_BACKGROUND_IMAGE : MUSIC_ART
    };
    byId.set(asset.id, asset);
    for (const former of entry.idsAnteriores ?? []) byId.set(former, asset);
    if (entry.tipo !== "cuento") {
      music.push(asset);
      continue;
    }
    const season = entry.temporada ?? GENERAL;
    const group = bySeason.get(season) ?? [];
    group.push(asset);
    bySeason.set(season, group);
    stories.push(asset);
  }
  return {
    revision: manifest.revision, schemaVersion: manifest.schemaVersion, elegibilidad: manifest.elegibilidad,
    stories, music, byId, bySeason,
    calendar: manifest.schemaVersion === 2 ? compileCalendar(manifest.calendario.reglas) : null
  };
}

export function createCatalogReader({
  bucket = process.env.AUDIO_BUCKET,
  region = process.env.AUDIO_REGION ?? "us-east-2",
  requireSeasonal = process.env.CATALOG_SCHEMA_MIN === "2",
  client = new S3Client({ region })
} = {}) {
  const cache = new Map();
  let confirmed;

  async function fromRevision(revision, abortSignal) {
    if (!REVISION_ID.test(revision ?? "")) throw new Error("INVALID_CATALOG_REVISION");
    if (cache.has(revision)) return cache.get(revision);
    const result = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: `${REVISION_PREFIX}${revision}.json` }),
      { abortSignal }
    );
    const manifest = verifyManifest(JSON.parse(await result.Body.transformToString()), revision);
    const view = catalogView(manifest);
    cache.set(revision, view);
    if (cache.size > 8) cache.delete(cache.keys().next().value);
    return view;
  }

  function matches(view, pointer) {
    return view.schemaVersion === pointer.schemaVersion && view.elegibilidad === pointer.elegibilidad;
  }

  async function recoverPublishedCatalog(failedVersion, currentPointer, forStory, abortSignal) {
    if (forStory && currentPointer?.schemaVersion !== 2) throw new Error("NO_RECOVERABLE_CATALOG");
    abortSignal.throwIfAborted();
    const result = await client.send(
      new ListObjectVersionsCommand({ Bucket: bucket, Prefix: POINTER_KEY, MaxKeys: 6 }),
      { abortSignal }
    );

    for (const version of result.Versions ?? []) {
      if (abortSignal.aborted) break;
      if (version.Key !== POINTER_KEY || !version.VersionId || version.VersionId === failedVersion) continue;
      try {
        const result = await client.send(
          new GetObjectCommand({ Bucket: bucket, Key: POINTER_KEY, VersionId: version.VersionId }),
          { abortSignal }
        );
        const pointer = verifyPointer(JSON.parse(await result.Body.transformToString()));
        if (forStory && (pointer.schemaVersion !== 2 || pointer.elegibilidad !== currentPointer.elegibilidad)) continue;
        const view = await fromRevision(pointer.revision, abortSignal);
        if (matches(view, pointer)) return view;
      } catch {
        // An unreadable version cannot establish a recoverable published catalog.
      }
    }
    throw new Error("NO_RECOVERABLE_CATALOG");
  }

  return async (revision, mode = "story") => {
    if (!bucket) throw new Error("MISSING_CATALOG_BUCKET");
    if (revision) return fromRevision(revision, AbortSignal.timeout(CATALOG_READ_MS));

    const forStory = mode !== "music";
    const seasonalStory = forStory && requireSeasonal;
    // The active seasonal revision often has no compatible predecessor after an editorial change.
    const abortSignal = AbortSignal.timeout(seasonalStory ? CATALOG_READ_MS : CURRENT_READ_MS);
    const cached = confirmed;
    let attemptedVersion;
    let pointer;
    let catalogPhase = "pointer";
    try {
      const result = await client.send(new GetObjectCommand({
        Bucket: bucket, Key: POINTER_KEY, ...(cached?.etag && { IfNoneMatch: cached.etag })
      }), { abortSignal });
      attemptedVersion = result.VersionId;
      pointer = verifyPointer(JSON.parse(await result.Body.transformToString()));
      if (seasonalStory && pointer.schemaVersion !== 2) throw new Error("SEASONAL_CATALOG_REQUIRED");
      catalogPhase = "manifest";
      const view = await fromRevision(pointer.revision, abortSignal);
      if (!matches(view, pointer)) throw new Error("CATALOG_POINTER_MISMATCH");
      confirmed = { view, etag: result.ETag };
      return view;
    } catch (error) {
      if (cached && (!forStory || !requireSeasonal || cached.view.schemaVersion === 2)
        && (error.$metadata?.httpStatusCode === 304 || error.name === "NotModified")) return cached.view;
      if (cached && (!forStory || (pointer?.schemaVersion === 2 && matches(cached.view, pointer)))) return cached.view;
      const catalogReason = catalogFailureReason(error, abortSignal);
      const recoverySignal = AbortSignal.timeout(RECOVERY_READ_MS);
      try {
        return await recoverPublishedCatalog(attemptedVersion, pointer, forStory,
          seasonalStory ? AbortSignal.any([abortSignal, recoverySignal]) : recoverySignal);
      } catch {
        throw Object.assign(new Error("NO_RECOVERABLE_CATALOG", { cause: error }), { catalogPhase, catalogReason });
      }
    }
  };
}
