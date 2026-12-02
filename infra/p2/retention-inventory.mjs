import { createRequire } from "node:module";
import { POINTER_KEY, REVISION_ID, REVISION_PREFIX, verifyManifest, verifyPointer } from "../../lambda/catalog-schema.mjs";

const { GetObjectCommand, S3Client, paginateListObjectVersions } =
  createRequire(new URL("../../lambda/package.json", import.meta.url))("@aws-sdk/client-s3");

const bucket = process.env.AUDIO_BUCKET;
const dayMs = 86400000;
const reference = (key, versionId) => JSON.stringify([key, versionId]);

async function inventory() {
  if (!/^luny-p1-audio-lab-[a-z0-9-]+$/.test(bucket ?? "")) throw new Error("DEVELOPMENT_BUCKET_REQUIRED");
  const client = new S3Client({ region: "us-east-2" });
  const versions = async (Prefix) => {
    const objects = [];
    const markers = [];
    for await (const page of paginateListObjectVersions({ client }, { Bucket: bucket, Prefix })) {
      objects.push(...(page.Versions ?? []));
      markers.push(...(page.DeleteMarkers ?? []));
    }
    return { objects, markers };
  };
  const read = async (Key, VersionId) => {
    const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key, VersionId }));
    return JSON.parse(await result.Body.transformToString());
  };
  const listPointers = async () => {
    const list = await versions(POINTER_KEY);
    return list.objects.filter((entry) => entry.Key === POINTER_KEY);
  };

  const pointers = await listPointers();
  if (!pointers.length || !pointers.some((pointer) => pointer.IsLatest)) throw new Error("NO_CURRENT_POINTER");
  const revisions = new Set();
  for (const pointer of pointers) {
    const { revision } = verifyPointer(await read(POINTER_KEY, pointer.VersionId));
    revisions.add(revision);
  }

  const referenced = new Set();
  const active = new Set();
  for (const revision of revisions) {
    const manifest = verifyManifest(await read(`${REVISION_PREFIX}${revision}.json`), revision);
    for (const entry of manifest.entradas) {
      if (entry.activo) active.add(reference(entry.key, entry.activo.versionId));
      if (entry.observado?.versionId) referenced.add(reference(entry.key, entry.observado.versionId));
    }
  }

  const now = Date.now();
  const snapshots = await versions(REVISION_PREFIX);
  const publications = await versions("publicacion/");
  const refreshed = await listPointers();
  if (JSON.stringify(pointers.map((p) => p.VersionId)) !== JSON.stringify(refreshed.map((p) => p.VersionId))) {
    throw new Error("CATALOG_CHANGED_DURING_INVENTORY");
  }
  const existing = new Set(publications.objects.map((p) => reference(p.Key, p.VersionId)));
  if ([...active].some((version) => !existing.has(version))) throw new Error("REFERENCED_AUDIO_VERSION_MISSING");

  const marked = new Set(publications.markers.filter((entry) => entry.IsLatest).map((entry) => entry.Key));
  const orphans = snapshots.objects.filter(({ Key }) => {
    const revision = Key.slice(REVISION_PREFIX.length, -5);
    return Key.endsWith(".json") && REVISION_ID.test(revision) && !revisions.has(revision);
  });
  const unreferenced = publications.objects.filter(({ IsLatest, Key, VersionId }) => {
    const object = reference(Key, VersionId);
    return !IsLatest && marked.has(Key) && !active.has(object) && !referenced.has(object);
  });
  const describe = ({ Key, VersionId, LastModified, Size }) => ({
    key: Key, versionId: VersionId, lastModified: LastModified, bytes: Size
  });
  return {
    pointerVersions: pointers.length,
    committedRevisions: revisions.size,
    referencedAudioVersions: active.size,
    snapshotOrphans: orphans.length,
    unreferencedAudioUnderDeleteMarkers: unreferenced.length,
    reviewSnapshots: orphans.filter((entry) => now - entry.LastModified >= 7 * dayMs).map(describe),
    reviewUnreferencedAudio: unreferenced.filter((entry) => now - entry.LastModified >= 30 * dayMs).map(describe)
  };
}

try {
  console.log(JSON.stringify(await inventory(), null, 2));
} catch (error) {
  console.error(/^[A-Z_]{3,60}$/.test(error.message ?? "") ? error.message : "P2_RETENTION_INVENTORY_FAILED");
  process.exitCode = 1;
}
