import assert from "node:assert/strict";
import { execFile as command } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { probeAudio } from "./probe-audio.mjs";
import { reconcilePublishedKeys } from "./reconcile.mjs";

const run = promisify(command);
const bucket = process.env.AUDIO_BUCKET;
const runId = process.env.GITHUB_RUN_ID;
assert.match(bucket ?? "", /^luny-p1-audio-lab-[a-z0-9-]+$/);
assert.match(runId ?? "", /^\d+$/);
const folder = await mkdtemp(join(tmpdir(), "luny-p2-validation-"));
const batchPrefix = `publicacion/cuentos/p2-verificacion-${runId}-`;
const planned = new Set();
const opts = { maxBuffer: 1024 * 1024, timeout: 45000 };
const s3 = async (operation, args) => {
  const { stdout } = await run("aws", ["s3api", operation, "--region", "us-east-2", "--bucket", bucket, ...args], opts);
  return stdout.trim() ? JSON.parse(stdout) : {};
};

const manifestFile = join(folder, "manifest.json");
const pointerFile = join(folder, "pointer.json");
async function catalog() {
  try {
    await s3("get-object", ["--key", "catalogo/v1/actual.json", pointerFile]);
  } catch (error) {
    if (/NoSuchKey|AccessDenied/.test(error.stderr ?? "")) return null;
    throw error;
  }
  const { revision } = JSON.parse(await readFile(pointerFile, "utf8"));
  await s3("get-object", ["--key", `catalogo/v1/revisiones/${revision}.json`, manifestFile]);
  const { entradas } = JSON.parse(await readFile(manifestFile, "utf8"));
  return new Map(entradas.map((entry) => [entry.key, entry]));
}
async function waitCatalog(condition, phase) {
  for (let attempt = 0; attempt < 75; attempt++) {
    const entries = await catalog();
    if (entries && condition(entries)) return entries;
    await sleep(3000);
  }
  throw new Error(`CATALOG_TIMEOUT_${phase}`);
}
async function seedP1() {
  const previous = await catalog();
  const seed = JSON.parse(await readFile(new URL("../../lambda/indexer/seed.json", import.meta.url), "utf8"));
  for (const [key, entry] of Object.entries(seed)) {
    if (previous?.has(key)) continue;
    const found = await s3("list-objects-v2", ["--prefix", key, "--max-items", "2"]);
    if (found.Contents?.some(({ Key }) => Key === key)) continue;
    const copy = await s3("copy-object", ["--key", key, "--copy-source", `${bucket}/audio/${entry.legacyId}.mp3`]);
    if (!copy.VersionId || copy.VersionId === "null") throw new Error("SEED_VERSIONING_REQUIRED");
  }
  const entries = await waitCatalog((catalog) => Object.keys(seed).every((key) => catalog.has(key)), "SEED");
  assert.ok(Object.keys(seed).every((key) => entries.get(key).activo || entries.get(key).observado.estado === "retirado"));
  return entries;
}
async function tone(index) {
  const file = join(folder, `fixture-${index}.mp3`);
  await run("ffmpeg", ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
    `sine=frequency=${500 + index * 71}:sample_rate=44100`,
    "-t", "0.8", "-c:a", "libmp3lame", "-b:a", "64k", file], opts);
  return file;
}
async function put(key, file) {
  planned.add(key);
  const { VersionId } = await s3("put-object", ["--key", key, "--content-type", "audio/mpeg", "--body", file]);
  assert.ok(VersionId && VersionId !== "null", "S3 versioning is required");
  return VersionId;
}
async function clean() {
  const removed = await Promise.allSettled([...planned].map((key) => s3("delete-object", ["--key", key])));
  if (removed.some(({ status }) => status === "rejected")) throw new Error("FIXTURE_CLEANUP_FAILED");
  if (planned.size) {
    await waitCatalog((entries) => [...planned].every((key) => !entries.get(key)?.activo), "CLEANUP");
  }
}

try {
  const baseline = await seedP1();
  const files = await Promise.all(Array.from({ length: 21 }, (_, index) => tone(index)));
  const keys = Array.from({ length: 20 }, (_, index) => `${batchPrefix}${index === 0 ? "Navidad en la cabaña" : index}.mp3`);
  const start = Date.now();
  for (const key of keys) planned.add(key);
  const uploaded = await Promise.allSettled(keys.map((key, index) => put(key, files[index])));
  if (uploaded.some(({ status }) => status === "rejected")) throw new Error("CONCURRENT_UPLOAD_FAILED");
  const versions = uploaded.map(({ value }) => value);
  const initial = await waitCatalog((entries) => keys.every((key, index) =>
    entries.get(key)?.activo?.versionId === versions[index]), "CONCURRENT");
  const elapsed = Date.now() - start;
  assert.equal(new Set(keys.map((key) => initial.get(key).id)).size, 20);
  for (const [key, entry] of baseline) {
    if (entry.activo) assert.equal(initial.get(key)?.activo?.versionId, entry.activo.versionId);
  }

  const reconciliation = await reconcilePublishedKeys({ bucket, queueUrl: process.env.CATALOG_QUEUE_URL, pageSize: 5 });
  assert.ok(reconciliation.pages > 2 && reconciliation.keys >= keys.length);

  const first = keys[0];
  const firstEntry = initial.get(first);
  const probe = await probeAudio({ bucket, query: firstEntry.id });
  const invalidVersion = await put(first, fileURLToPath(import.meta.url));
  const invalid = await waitCatalog((m) => m.get(first)?.observado?.versionId === invalidVersion, "INVALID");
  assert.equal(invalid.get(first).observado.estado, "rechazado");
  assert.equal(invalid.get(first).activo.versionId, versions[0]);

  const duplicateKey = `${batchPrefix}duplicado.mp3`;
  const duplicateVersion = await put(duplicateKey, files[1]);
  const duplicate = await waitCatalog((m) => m.get(duplicateKey)?.observado?.versionId === duplicateVersion, "DUPLICATE");
  assert.equal(duplicate.get(duplicateKey).observado.estado, "duplicado");
  assert.equal(duplicate.get(duplicateKey).activo, null);

  const replacementVersion = await put(first, files[20]);
  const replacement = await waitCatalog((m) => m.get(first)?.activo?.versionId === replacementVersion, "REPLACEMENT");
  assert.equal(replacement.get(first).id, firstEntry.id);
  assert.notEqual(replacement.get(first).activo.sha256, firstEntry.activo.sha256);

  const deletion = await s3("delete-object", ["--key", first]);
  assert.equal(deletion.DeleteMarker, true);
  await waitCatalog((m) => m.get(first)?.observado?.estado === "retirado", "DELETE");
  const nextVersion = await put(first, files[20]);
  const restored = await waitCatalog((m) => m.get(first)?.activo?.versionId === nextVersion, "REACTIVATE");
  assert.equal(restored.get(first).id, firstEntry.id);

  await clean();
  planned.clear();
  console.log(JSON.stringify({ concurrentStories: 20, publicationMs: elapsed,
    initialActive: [...baseline.values()].filter(({ activo }) => activo).length,
    isolatedProbe: { unsigned: probe.unsigned, range: probe.range },
    reconciledPages: reconciliation.pages,
    invalidReplacement: true, duplicate: true, replacement: true, deleteMarker: true,
    reactivation: true, testObjectsRetired: 21 }));
} catch (error) {
  const code = typeof error.message === "string" && /^[A-Z_]+$/.test(error.message)
    ? error.message : error.code === "ERR_ASSERTION" ? "CATALOG_ACCEPTANCE_ASSERTION" : "CATALOG_OPERATION_FAILED";
  console.error(code);
  process.exitCode = 1;
} finally {
  try {
    await clean();
  } catch {
    console.error("CATALOG_FIXTURE_CLEANUP_PENDING");
    process.exitCode = 1;
  }
  await rm(folder, { recursive: true, force: true });
}
