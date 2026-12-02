import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { publicationType } from "./catalog-schema.mjs";

const MAX_TTL_SECONDS = 3600;
const CREDENTIAL_EXPIRY_MARGIN_SECONDS = 5;
const AUDIO_KEY = /^[a-z0-9][a-z0-9-]*\.mp3$/;

export const createS3AudioUrlProvider = ({
  bucket = process.env.AUDIO_BUCKET,
  prefix = process.env.AUDIO_PREFIX ?? "",
  region = process.env.AUDIO_REGION ?? "us-east-2",
  ttlSeconds = Number(process.env.AUDIO_URL_TTL_SECONDS ?? MAX_TTL_SECONDS),
  client = new S3Client({ region }),
  now = () => new Date()
} = {}) => {
  if (!bucket || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > MAX_TTL_SECONDS) {
    throw new Error("Invalid audio access configuration");
  }
  if (prefix && !/^(?:[a-z0-9-]+\/)+$/.test(prefix)) {
    throw new Error("Invalid audio prefix");
  }

  return async (asset) => {
    const legacy = typeof asset === "string";
    if (legacy ? !AUDIO_KEY.test(asset) : !publicationType(asset?.key)
      || typeof asset.versionId !== "string" || !asset.versionId || asset.versionId === "null") {
      throw new Error("Invalid audio object key or version");
    }
    const object = legacy
      ? { Key: `${prefix}${asset}` }
      : { Key: asset.key, VersionId: asset.versionId, ResponseContentType: "audio/mpeg" };

    const credentials = await client.config.credentials();
    const signingDate = now();
    const expiresIn = credentials.expiration
      ? Math.min(ttlSeconds, Math.floor((credentials.expiration.getTime() - signingDate.getTime()) / 1000)
          - CREDENTIAL_EXPIRY_MARGIN_SECONDS)
      : ttlSeconds;
    if (expiresIn < 1) throw new Error("Audio signing credentials expire too soon");

    // Resolve a single credential snapshot for the TTL calculation and the signature.
    const signingClient = new S3Client({ region, credentials });
    try {
      const command = new GetObjectCommand({ Bucket: bucket, ...object });
      return await getSignedUrl(signingClient, command, { expiresIn, signingDate });
    } finally {
      signingClient.destroy();
    }
  };
};
