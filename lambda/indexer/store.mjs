import { randomUUID } from "node:crypto";
import { GetObjectCommand, ListObjectVersionsCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { POINTER_KEY, REVISION_PREFIX, verifyManifest, verifyPointer } from "../catalog-schema.mjs";

export function createStore(client, bucket) {
  async function read(key) {
    const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    return { value: JSON.parse(await response.Body.transformToString()), etag: response.ETag };
  }

  async function* versions(key) {
    let markers = {};
    do {
      const page = await client.send(new ListObjectVersionsCommand({
        Bucket: bucket, Prefix: key, MaxKeys: 1, ...markers
      }));
      const marker = page.DeleteMarkers?.[0];
      const entry = marker ?? page.Versions?.[0];
      if (entry?.Key !== key) return;
      yield { id: entry.VersionId, deleted: Boolean(marker), size: entry.Size };
      if (!page.IsTruncated || page.NextKeyMarker !== key) return;
      markers = { KeyMarker: page.NextKeyMarker, VersionIdMarker: page.NextVersionIdMarker };
    } while (true);
  }

  return {
    async latest(key) {
      for await (const version of versions(key)) return version;
      return null;
    },
    async canKeep(key, observed, active) {
      for await (const version of versions(key)) {
        if (version.deleted) return false;
        if (version.id === active.versionId) return true;
      }
      return false;
    },
    async load() {
      let pointer;
      try {
        pointer = await read(POINTER_KEY);
      } catch (error) {
        if (error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404) {
          return { etag: null, entries: [] };
        }
        throw error;
      }
      const { revision } = verifyPointer(pointer.value);
      const manifest = await read(`${REVISION_PREFIX}${revision}.json`);
      return { etag: pointer.etag, entries: verifyManifest(manifest.value, revision).entradas };
    },
    async publish(entries, etag) {
      const revision = randomUUID();
      const pointer = { schemaVersion: 1, revision };
      const manifest = { ...pointer, entradas: entries };
      verifyManifest(manifest, revision);
      const options = { Bucket: bucket, ContentType: "application/json" };
      await client.send(new PutObjectCommand({
        ...options, Key: `${REVISION_PREFIX}${revision}.json`, Body: JSON.stringify(manifest), IfNoneMatch: "*"
      }));
      try {
        await client.send(new PutObjectCommand({
          ...options, Key: POINTER_KEY, Body: JSON.stringify(pointer),
          ...(etag ? { IfMatch: etag } : { IfNoneMatch: "*" })
        }));
      } catch (error) {
        if ([409, 412].includes(error.$metadata?.httpStatusCode)) return null;
        throw error;
      }
      return revision;
    }
  };
}
