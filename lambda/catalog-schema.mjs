import { createHash } from "node:crypto";
import { compileCalendar, GENERAL, validSeason } from "./calendar.mjs";

export const POINTER_KEY = "catalogo/v1/actual.json";
export const REVISION_PREFIX = "catalogo/v1/revisiones/";
export const PUBLICATION_PREFIX = "publicacion/";
export const REVISION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const CONTENT_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const SHA256 = /^[0-9a-f]{64}$/;

export function publicationAddress(key) {
  if (typeof key !== "string" || Buffer.byteLength(key) > 1024) return null;
  const match = /^publicacion\/(cuentos|musica)\/(?:([^/]+)\/)?([^/\u0000-\u001f\u007f]+)\.[mM][pP]3$/u.exec(key);
  if (!match || (match[2] && (!validSeason(match[2]) || match[1] === "musica"))) return null;
  const type = match[1] === "cuentos" ? "cuento" : "musica";
  return { type, nested: Boolean(match[2]), season: type === "cuento" ? (match[2] ?? GENERAL) : undefined };
}

export const publicationType = (key) => publicationAddress(key)?.type ?? null;

export const contentId = (type, key) =>
  `${type}-${createHash("sha256").update(key, "utf8").digest("hex")}`;

export function verifyPointer(pointer) {
  if (![1, 2].includes(pointer?.schemaVersion) || !REVISION_ID.test(pointer.revision ?? "")
    || (pointer.schemaVersion === 2 && !REVISION_ID.test(pointer.elegibilidad ?? ""))) {
    throw new Error("INVALID_CATALOG_POINTER");
  }
  return pointer;
}

export function verifyManifest(manifest, revision) {
  verifyPointer(manifest);
  if (manifest.revision !== revision || !Array.isArray(manifest.entradas)) {
    throw new Error("INVALID_CATALOG_MANIFEST");
  }
  const seasonal = manifest.schemaVersion === 2;
  const retiredKeys = new Set();
  if (seasonal) {
    if (typeof manifest.calendario?.versionId !== "string" || !manifest.calendario.versionId || manifest.calendario.versionId === "null" || !Array.isArray(manifest.traslados)) {
      throw new Error("INVALID_EDITORIAL_MANIFEST");
    }
    compileCalendar(manifest.calendario.reglas);
    for (const move of manifest.traslados) {
      if (publicationType(move?.origen) !== "cuento" || publicationType(move?.destino) !== "cuento"
        || move.origen === move.destino || !CONTENT_ID.test(move.id ?? "") || retiredKeys.has(move.origen)) {
        throw new Error("INVALID_STORY_RELOCATION");
      }
      retiredKeys.add(move.origen);
    }
  }
  const ids = new Set();
  const keys = new Set();
  const digests = new Set();
  for (const entry of manifest.entradas) {
    const address = publicationAddress(entry?.key);
    const type = address?.type;
    const active = entry?.activo;
    if (!type || entry.tipo !== type || ids.has(entry.id) || keys.has(entry.key) || retiredKeys.has(entry.key)
      || (seasonal && (!CONTENT_ID.test(entry.id ?? "") || entry.temporada !== address.season))
      || ((!seasonal || type === "musica") && (address.nested || entry.id !== contentId(type, entry.key)))
      || (entry.idsAnteriores !== undefined && (!Array.isArray(entry.idsAnteriores)
        || entry.idsAnteriores.some((id) => !CONTENT_ID.test(id))))) {
      throw new Error("INVALID_CATALOG_ENTRY");
    }
    ids.add(entry.id);
    keys.add(entry.key);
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
