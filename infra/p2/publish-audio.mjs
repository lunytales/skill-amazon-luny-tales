import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { contentId, POINTER_KEY, publicationType, REVISION_PREFIX, verifyManifest, verifyPointer } from "../../lambda/catalog-schema.mjs";

const { GetObjectCommand, PutObjectCommand, S3Client } = createRequire(new URL("../../lambda/package.json", import.meta.url))("@aws-sdk/client-s3");

async function publish({ bucket, type, file, filename = file ? basename(file) : "" }) {
  const folder = { cuento: "cuentos", musica: "musica" }[type];
  const key = `publicacion/${folder}/${filename}`;
  if (!file || !/^luny-p1-audio-lab-[a-z0-9-]+$/.test(bucket ?? "") || !folder || publicationType(key) !== type) {
    throw new Error("DEVELOPMENT_BUCKET_TYPE_AND_MP3_REQUIRED");
  }
  const info = await stat(file);
  if (!info.isFile()) throw new Error("MP3_FILE_REQUIRED");

  const client = new S3Client({ region: "us-east-2" });
  const { VersionId: versionId } = await client.send(new PutObjectCommand({
    Bucket: bucket, Key: key, ContentType: "audio/mpeg", ContentLength: info.size, Body: createReadStream(file)
  }));
  if (!versionId || versionId === "null") throw new Error("S3_VERSIONING_REQUIRED");
  const id = contentId(type, key);
  const getJson = async (objectKey) => {
    const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey }));
    return JSON.parse(await response.Body.transformToString());
  };

  for (let attempt = 0; attempt < 45; attempt++) {
    try {
      const { revision } = verifyPointer(await getJson(POINTER_KEY));
      const manifest = verifyManifest(await getJson(`${REVISION_PREFIX}${revision}.json`), revision);
      const entry = manifest.entradas.find((item) => item.id === id);
      if (entry?.observado.versionId === versionId) {
        return { id, versionId, estado: entry.observado.estado, motivo: entry.observado.motivo, revision };
      }
    } catch (error) {
      if (![403, 404].includes(error.$metadata?.httpStatusCode)) throw error;
    }
    await sleep(2000);
  }
  return { id, versionId, estado: "pendiente_de_verificacion" };
}

try {
  const [type, file, filename] = process.argv.slice(2);
  const result = await publish({ bucket: process.env.AUDIO_BUCKET, type, file, filename });
  console.log(JSON.stringify(result));
  if (result.estado !== "activo") process.exitCode = 2;
} catch (error) {
  const code = /^[A-Z_][A-Z0-9_]{2,54}$/.test(error.message ?? "") ? error.message : "P2_UPLOAD_OR_VERIFICATION_FAILED";
  console.error(code);
  process.exitCode = 1;
}
