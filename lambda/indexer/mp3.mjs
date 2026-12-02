import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { parseFile } from "music-metadata";

class RejectedAudio extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function inspectMp3(client, bucket, maxBytes) {
  return async (key, version, titleFromSeed) => {
    if (version.size === 0) return { reason: "EMPTY_AUDIO" };
    if (version.size > maxBytes) return { reason: "AUDIO_TOO_LARGE" };
    const temp = await mkdtemp(join(tmpdir(), "luny-"));
    try {
      const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, VersionId: version.id }));
      const file = join(temp, "audio.mp3");
      const hash = createHash("sha256");
      let bytes = 0;
      const measure = new Transform({
        transform(chunk, encoding, next) {
          bytes += chunk.length;
          if (bytes > maxBytes) return next(new RejectedAudio("AUDIO_TOO_LARGE"));
          hash.update(chunk);
          next(null, chunk);
        }
      });
      await pipeline(object.Body, measure, createWriteStream(file));
      if (bytes !== version.size) throw new Error("AUDIO_DOWNLOAD_LENGTH_CHANGED");

      let data;
      try {
        data = await parseFile(file, { duration: true, skipCovers: true });
      } catch (error) {
        if (error.code && ["EIO", "ENOENT", "EACCES", "ENOSPC"].includes(error.code)) throw error;
        return { reason: "INVALID_MP3" };
      }
      const { format, common } = data;
      const duracionMs = Math.round(Number(format.duration) * 1000);
      if (format.container !== "MPEG" || !/layer\s+3\b/i.test(format.codec ?? "")
        || !Number.isSafeInteger(duracionMs) || duracionMs <= 0 || !format.sampleRate || !format.bitrate) {
        return { reason: "INVALID_MP3" };
      }
      const fileName = key.split("/").at(-1).replace(/\.mp3$/iu, "");
      const cleanTitle = (value) => value.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().normalize("NFC").slice(0, 160);
      const title = cleanTitle(titleFromSeed ?? common.title ?? "") || cleanTitle(fileName) || "Audio";
      return { asset: { versionId: version.id, sha256: hash.digest("hex"), titulo: title, duracionMs, bytes } };
    } catch (error) {
      if (error instanceof RejectedAudio) return { reason: error.code };
      throw error;
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  };
}
