import assert from "node:assert/strict";
import { test } from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import { createS3AudioUrlProvider } from "../audio-access.mjs";

const signingDate = new Date("2030-01-02T00:00:00Z");
const fakeCredentials = (expiration) => ({
  accessKeyId: "fake-only-used-in-tests", secretAccessKey: "test-signature-secret",
  sessionToken: "test-session", expiration
});
const provider = (expiration, ttlSeconds = 3600) => createS3AudioUrlProvider({
  bucket: "private-candidate-example", prefix: "audio/", region: "us-east-2", ttlSeconds,
  now: () => signingDate,
  client: new S3Client({ region: "us-east-2", credentials: fakeCredentials(expiration) })
});

test("signs the exact Ohio object and clamps TTL to the credentials", async () => {
  const signer = provider(new Date(signingDate.getTime() + 125000));
  const url = new URL(await signer("cuento-uno.mp3"));
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "private-candidate-example.s3.us-east-2.amazonaws.com");
  assert.equal(url.pathname, "/audio/cuento-uno.mp3");
  assert.equal(url.searchParams.get("X-Amz-Expires"), "120");
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.ok(url.searchParams.get("X-Amz-Signature"));
});

test("rejects path traversal and credentials outside the expiry margin", async () => {
  await assert.rejects(provider(undefined)("../private.mp3"), /Invalid audio object key/);
  await assert.rejects(provider(new Date(signingDate.getTime() + 4000))("m-1.mp3"), /expire too soon/);
  const short = await provider(undefined, 8)("m-1.mp3");
  assert.equal(new URL(short).searchParams.get("X-Amz-Expires"), "8");
});

test("signs the validated version of a UTF-8 key", async () => {
  const key = "publicacion/cuentos/Navidad en la cabaña.mp3";
  const url = new URL(await provider(undefined)({ key, versionId: "a-test-version" }));
  assert.equal(decodeURIComponent(url.pathname), `/${key}`);
  assert.equal(url.searchParams.get("versionId"), "a-test-version");
  assert.equal(url.searchParams.get("response-content-type"), "audio/mpeg");
});
