import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { POINTER_KEY, REVISION_PREFIX, publicationType, verifyManifest, verifyPointer } from "../../lambda/catalog-schema.mjs";

const { GetObjectCommand, S3Client, paginateListObjectsV2 } = createRequire(new URL("../../lambda/package.json", import.meta.url))("@aws-sdk/client-s3");
const run = promisify(execFile);

export async function reconcilePublishedKeys({
  bucket, queueUrl, pageSize, client = new S3Client({ region: "us-east-2" }), send = run
}) {
  if (!/^luny-p1-audio-lab-[a-z0-9-]+$/.test(bucket ?? "")
    || !/^https:\/\/sqs\.us-east-2\.amazonaws\.com\/\d{12}\/luny-p2-[a-zA-Z0-9-]+-CatalogEvents-[a-zA-Z0-9]+$/.test(queueUrl ?? "")) {
    throw new Error("DEVELOPMENT_TARGET_REQUIRED");
  }
  const keys = new Set();
  let pages = 0;
  for (const prefix of ["publicacion/cuentos/", "publicacion/musica/"]) {
    for await (const page of paginateListObjectsV2({ client, pageSize }, { Bucket: bucket, Prefix: prefix })) {
      pages++;
      for (const { Key } of page.Contents ?? []) {
        if (publicationType(Key)) keys.add(Key);
      }
    }
  }

  const getJson = async (key) => {
    const value = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    return JSON.parse(await value.Body.transformToString());
  };
  const pointer = verifyPointer(await getJson(POINTER_KEY));
  const snapshot = verifyManifest(await getJson(`${REVISION_PREFIX}${pointer.revision}.json`), pointer.revision);
  for (const { key, activo } of snapshot.entradas) if (activo) keys.add(key);

  // Queue messages are only reconciliation hints. The indexer reads the authoritative object state.
  const all = [...keys];
  for (let base = 0; base < all.length; base += 10) {
    const entries = all.slice(base, base + 10).map((key, index) => ({
      Id: String(index),
      MessageBody: JSON.stringify({ Records: [{ s3: {
        bucket: { name: bucket }, object: { key: encodeURIComponent(key) }
      } }] })
    }));
    const { stdout } = await send("aws", ["sqs", "send-message-batch", "--region", "us-east-2",
      "--queue-url", queueUrl, "--entries", JSON.stringify(entries)], { timeout: 30000 });
    if (JSON.parse(stdout).Failed?.length) throw new Error("RECONCILIATION_BATCH_PARTIALLY_FAILED");
  }
  return { pages, keys: keys.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await reconcilePublishedKeys({
      bucket: process.env.AUDIO_BUCKET, queueUrl: process.env.CATALOG_QUEUE_URL
    });
    console.log(JSON.stringify(result));
  } catch {
    console.error("No se pudo solicitar la conciliación del catálogo de Development.");
    process.exitCode = 1;
  }
}
