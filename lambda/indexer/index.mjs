import { readFileSync } from "node:fs";
import { S3Client } from "@aws-sdk/client-s3";
import { CALENDAR_KEY } from "../calendar.mjs";
import { publicationType } from "../catalog-schema.mjs";
import { createStore } from "./store.mjs";
import { createReconciler } from "./reconcile.mjs";
import { createRelocator } from "./relocate.mjs";
import { inspectMp3 } from "./mp3.mjs";

const bucket = process.env.AUDIO_BUCKET;
const client = new S3Client({ region: "us-east-2" });
const maxBytes = Number(process.env.MAX_AUDIO_BYTES ?? 134217728);
const seed = JSON.parse(readFileSync(new URL("./seed.json", import.meta.url), "utf8"));
const store = createStore(client, bucket);
const inspect = inspectMp3(client, bucket, maxBytes);
const reconcile = createReconciler({ store, inspect, seed });
const relocate = createRelocator({ store, inspect });

function messageKeys(message) {
  const payload = JSON.parse(message.body);
  const keys = [];
  for (const record of payload.Records ?? []) {
    if (record.s3?.bucket?.name !== bucket) continue;
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    if (key === CALENDAR_KEY || publicationType(key)) keys.push(key);
    else console.log(JSON.stringify({ event: "catalog_publication", status: "rechazado", reason: "INVALID_KEY" }));
  }
  return keys;
}

export async function handler(event) {
  // This branch is available only to an IAM-authorized direct Lambda invocation.
  // S3 and SQS payloads enter the separate Records branch.
  if (event.operation === "relocate" && event.bucket === bucket) return relocate(event);
  const batchItemFailures = [];
  const pending = [];
  for (const message of event.Records ?? []) {
    try {
      const keys = messageKeys(message);
      if (keys.length) pending.push({ id: message.messageId, keys });
    } catch {
      console.error(JSON.stringify({ event: "catalog_queue_error", reason: "INVALID_MESSAGE" }));
      batchItemFailures.push({ itemIdentifier: message.messageId });
    }
  }
  if (!pending.length) return { batchItemFailures };
  try {
    await reconcile([...new Set(pending.flatMap(({ keys }) => keys))]);
  } catch (error) {
    // Retry current candidate keys without writing credentials, keys or raw SDK exceptions to logs.
    const reason = /^[A-Z_]{3,55}$/.test(error.message ?? "") ? error.message : "RECONCILIATION_FAILED";
    const actionError = /^[A-Za-z]{3,55}$/.test(error.name ?? "") ? error.name : undefined;
    const statusCode = error.$metadata?.httpStatusCode;
    console.error(JSON.stringify({ event: "catalog_retry", reason, actionError, statusCode }));
    for (const message of pending) batchItemFailures.push({ itemIdentifier: message.id });
  }
  return { batchItemFailures };
}
