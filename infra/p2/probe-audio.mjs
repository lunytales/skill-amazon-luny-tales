import { pathToFileURL } from "node:url";
import { createCatalogReader, SHARED_BACKGROUND_IMAGE } from "../../lambda/catalog.mjs";
import { createS3AudioUrlProvider } from "../../lambda/audio-access.mjs";
import { audioMetadata, playAudio } from "../../lambda/audio-player.mjs";
import { encodeToken } from "../../lambda/playback-session.mjs";

export async function probeAudio({ bucket, query, revision }) {
  if (!/^luny-p1-audio-lab-[a-z0-9-]+$/.test(bucket ?? "") || !query) {
    throw new Error("DEVELOPMENT_BUCKET_AND_ID_REQUIRED");
  }
  const view = await createCatalogReader({ bucket })(revision);
  const asset = view.byId.get(query) ?? [...view.stories, ...view.music].find(({ key }) => key === query);
  if (!asset) throw new Error("ACTIVE_AUDIO_NOT_FOUND");

  const sign = createS3AudioUrlProvider({ bucket, region: "us-east-2", ttlSeconds: 60 });
  const url = await sign(asset);
  const step = asset.kind === "cuento" ? "cuento" : undefined;
  const token = encodeToken({
    v: 2, rev: view.revision, seed: "0".repeat(32), mode: step ? "story" : "music", trackIndex: 1,
    ...(step ? { step, storyId: asset.id } : { trackId: asset.id })
  });
  const { response } = playAudio(url, token, null, audioMetadata(asset, SHARED_BACKGROUND_IMAGE, step));
  const [directive] = response.directives;

  const unsigned = new URL(url);
  unsigned.search = "";
  const denied = await fetch(unsigned, { headers: { Range: "bytes=0-63" }, redirect: "error" });
  await denied.body?.cancel();
  const signed = await fetch(directive.audioItem.stream.url, {
    headers: { Range: "bytes=0-63" }, redirect: "error"
  });
  const size = (await signed.arrayBuffer()).byteLength;
  if (denied.status !== 403 || signed.status !== 206 || size !== 64
    || signed.headers.get("content-type") !== "audio/mpeg") {
    throw new Error("AUDIO_ACCESS_PROBE_FAILED");
  }
  return { id: asset.id, tipo: asset.kind, revision: view.revision, versionId: asset.versionId,
    directive: directive.type, unsigned: denied.status, range: signed.status, bytes: size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await probeAudio({ bucket: process.env.AUDIO_BUCKET, query: process.argv[2], revision: process.argv[3] });
    console.log(JSON.stringify(result));
  } catch {
    console.error("No se pudo comprobar el audio privado de Development.");
    process.exitCode = 1;
  }
}
