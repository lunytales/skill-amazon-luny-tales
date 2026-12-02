import { createHash } from "node:crypto";

export const POINTER_KEY = "catalogo/v1/actual.json";
export const REVISION_PREFIX = "catalogo/v1/revisiones/";
export const PUBLICATION_PREFIX = "publicacion/";
export const REVISION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const CONTENT_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const SHA256 = /^[0-9a-f]{64}$/;

export const publicationType = (key) => {
  const match = /^publicacion\/(cuentos|musica)\/([^/\u0000-\u001f\u007f]+)\.mp3$/iu.exec(key ?? "");
  if (!match || Buffer.byteLength(key) > 1024) return null;
  if (key.startsWith("publicacion/cuentos/")) return "cuento";
  if (key.startsWith("publicacion/musica/")) return "musica";
  return null;
};

export const contentId = (type, key) =>
  `${type}-${createHash("sha256").update(key, "utf8").digest("hex")}`;

export function verifyPointer(pointer) {
  if (pointer?.schemaVersion !== 1 || !REVISION_ID.test(pointer.revision ?? "")) {
    throw new Error("INVALID_CATALOG_POINTER");
  }
  return pointer;
}

export function verifyManifest(manifest, revision) {
  verifyPointer(manifest);
  if (manifest.revision !== revision || !Array.isArray(manifest.entradas)) {
    throw new Error("INVALID_CATALOG_MANIFEST");
  }
  const ids = new Set();
  const digests = new Set();
  for (const entry of manifest.entradas) {
    const type = publicationType(entry?.key);
    const active = entry?.activo;
    if (!type || entry.tipo !== type || entry.id !== contentId(type, entry.key) || ids.has(entry.id)
      || (entry.idsAnteriores !== undefined && (!Array.isArray(entry.idsAnteriores)
        || entry.idsAnteriores.some((id) => !CONTENT_ID.test(id))))) {
      throw new Error("INVALID_CATALOG_ENTRY");
    }
    ids.add(entry.id);
    if (active === null) continue;
    if (typeof active?.versionId !== "string" || !active.versionId || active.versionId === "null"
      || typeof active.titulo !== "string" || !active.titulo.trim() || !SHA256.test(active.sha256 ?? "")
      || !Number.isSafeInteger(active.duracionMs) || active.duracionMs <= 0
      || !Number.isSafeInteger(active.bytes) || active.bytes <= 0
      || (active.portadaKey !== undefined && !/^[a-zA-Z0-9_-]+\.(?:jpg|png)$/.test(active.portadaKey))) {
      throw new Error("INVALID_CATALOG_ASSET");
    }
    const digest = `${type}:${active.sha256}`;
    if (digests.has(digest)) throw new Error("DUPLICATE_CATALOG_ASSET");
    digests.add(digest);
  }
  return manifest;
}
