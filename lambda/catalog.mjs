import { GetObjectCommand, ListObjectVersionsCommand, S3Client } from "@aws-sdk/client-s3";
import { POINTER_KEY, REVISION_PREFIX, REVISION_ID, verifyManifest, verifyPointer } from "./catalog-schema.mjs";

const VISUAL_BASE = "https://luma-tales-audio.s3.us-east-2.amazonaws.com/visuals/audio";
export const MUSIC_ART = `${VISUAL_BASE}/music.jpg`;
export const SHARED_BACKGROUND_IMAGE = `${VISUAL_BASE}/bg.jpg`;

export function catalogView(manifest) {
  const stories = [];
  const music = [];
  const byId = new Map();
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
    (entry.tipo === "cuento" ? stories : music).push(asset);
  }
  return { revision: manifest.revision, stories, music, byId };
}

export function createCatalogReader({
  bucket = process.env.AUDIO_BUCKET,
  region = process.env.AUDIO_REGION ?? "us-east-2",
  client = new S3Client({ region })
} = {}) {
  const cache = new Map();
  let current;
  let etag;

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

  async function recoverPublishedCatalog(failedVersion) {
    const abortSignal = AbortSignal.timeout(1100);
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
        return await fromRevision(pointer.revision, abortSignal);
      } catch {
        // An unreadable version cannot establish a recoverable published catalog.
      }
    }
    throw new Error("NO_RECOVERABLE_CATALOG");
  }

  return async (revision) => {
    if (!bucket) throw new Error("MISSING_CATALOG_BUCKET");
    if (revision) return fromRevision(revision, AbortSignal.timeout(2100));
    const abortSignal = AbortSignal.timeout(1000);
    let attemptedVersion;
    try {
      const result = await client.send(new GetObjectCommand({
        Bucket: bucket, Key: POINTER_KEY, ...(etag && { IfNoneMatch: etag })
      }), { abortSignal });
      attemptedVersion = result.VersionId;
      const pointer = verifyPointer(JSON.parse(await result.Body.transformToString()));
      current = await fromRevision(pointer.revision, abortSignal);
      etag = result.ETag;
    } catch {
      if (!current) current = await recoverPublishedCatalog(attemptedVersion);
    }
    return current;
  };
}
