import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { POINTER_KEY, REVISION_PREFIX, verifyManifest, verifyPointer } from "../../lambda/catalog-schema.mjs";

const { GetObjectCommand, PutObjectCommand, S3Client } =
  createRequire(new URL("../../lambda/package.json", import.meta.url))("@aws-sdk/client-s3");
const legacy = JSON.parse(await readFile(new URL("../../lambda/indexer/seed.json", import.meta.url), "utf8"));
const account = "089534984729";
const region = "us-east-2";
const bucket = `luny-tales-live-catalog-${account}`;

async function prepare(path) {
  const inventory = JSON.parse(await readFile(path, "utf8"));
  assert.equal(inventory.account, account);
  assert.equal(inventory.region, region);
  assert.equal(inventory.target, bucket);
  const revision = inventory.developmentRevision;
  const { entradas } = verifyManifest({ schemaVersion: 1, revision, entradas: inventory.entries }, revision);
  assert.equal(entradas.filter((entry) => entry.tipo === "cuento").length, 4);
  assert.equal(entradas.filter((entry) => entry.tipo === "musica").length, 8);
  for (const [key, { legacyId }] of Object.entries(legacy)) {
    assert.ok(entradas.find((entry) => entry.key === key)?.idsAnteriores?.includes(legacyId));
  }
  for (const entry of entradas) {
    assert.equal(entry.file, `audios/${basename(entry.key)}`);
    const bytes = await readFile(resolve(dirname(path), entry.file));
    assert.equal(bytes.length, entry.activo.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.activo.sha256);
  }
  return { revision, entries: entradas };
}

async function publish(path, entries, developmentRevision) {
  const client = new S3Client({ region });
  const target = { Bucket: bucket, ExpectedBucketOwner: account };
  const uploaded = new Map();
  const approvedKeys = new Set(entries.map(({ key }) => key));

  try {
    for (const entry of entries) {
      const body = await readFile(resolve(dirname(path), entry.file));
      assert.equal(createHash("sha256").update(body).digest("hex"), entry.activo.sha256);
      try {
        const result = await client.send(new PutObjectCommand({
          ...target, Key: entry.key, IfNoneMatch: "*", Body: body, ContentType: "audio/mpeg"
        }));
        assert.ok(result.VersionId && result.VersionId !== "null", "LIVE_VERSIONING_REQUIRED");
        uploaded.set(entry.key, result.VersionId);
      } catch (error) {
        if (error.$metadata?.httpStatusCode !== 412) throw error;
      }
    }

    const read = async (Key) => {
      const result = await client.send(new GetObjectCommand({ ...target, Key }));
      return JSON.parse(await result.Body.transformToString());
    };
    for (let attempt = 0; attempt < 60; attempt++) {
      let snapshot;
      try {
        const { revision } = verifyPointer(await read(POINTER_KEY));
        snapshot = verifyManifest(await read(`${REVISION_PREFIX}${revision}.json`), revision);
      } catch (error) {
        if (![403, 404].includes(error.$metadata?.httpStatusCode)) throw error;
      }
      if (snapshot) {
        assert.notEqual(snapshot.revision, developmentRevision, "CATALOG_NOT_INDEPENDENT");
        const active = new Map(snapshot.entradas.filter((e) => e.activo).map((e) => [e.key, e]));
        for (const approved of entries) {
          const indexed = active.get(approved.key);
          if (!indexed) continue;
          assert.equal(indexed.id, approved.id);
          assert.equal(indexed.activo.sha256, approved.activo.sha256);
          assert.equal(indexed.activo.titulo, approved.activo.titulo);
          assert.equal(indexed.activo.bytes, approved.activo.bytes);
          assert.equal(indexed.activo.duracionMs, approved.activo.duracionMs);
          assert.equal(indexed.observado.estado, "activo");
          assert.equal(indexed.observado.versionId, indexed.activo.versionId);
          assert.deepEqual(indexed.idsAnteriores, approved.idsAnteriores);
          assert.notEqual(indexed.activo.versionId, approved.activo.versionId, "VERSION_NOT_INDEPENDENT");
          assert.equal(indexed.activo.versionId, uploaded.get(approved.key) ?? indexed.activo.versionId);
        }
        assert.ok([...active.keys()].every((key) => approvedKeys.has(key)), "UNEXPECTED_ACTIVE_AUDIO");
        if (active.size === entries.length) {
          return { revision: snapshot.revision, active: active.size, stories: 4, music: 8 };
        }
      }
      await delay(2000);
    }
    throw new Error("LIVE_SEED_INDEXING_PENDING");
  } finally {
    client.destroy();
  }
}

const [mode, file] = process.argv.slice(2);
try {
  assert.ok(file && ["--verify-local", "--publish"].includes(mode), "LIVE_SEED_MODE_AND_INVENTORY_REQUIRED");
  const { revision, entries } = await prepare(file);
  console.log(JSON.stringify(mode === "--publish" ? await publish(file, entries, revision)
    : { target: bucket, developmentRevision: revision, verified: entries.length, stories: 4, music: 8 }));
} catch (error) {
  const code = /^[A-Z_]{3,60}$/.test(error.message ?? "") ? error.message : "LIVE_SEED_VERIFICATION_FAILED";
  console.error(code);
  process.exitCode = 1;
}
