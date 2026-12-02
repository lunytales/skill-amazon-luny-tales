import { CONTENT_ID, REVISION_ID } from "./catalog-schema.mjs";

const AUDIO_TOKEN_MAX = 1024;

export function encodeToken(state) {
  const token = Buffer.from(JSON.stringify(state)).toString("base64url");
  if (token.length > AUDIO_TOKEN_MAX) throw new Error("AUDIO_TOKEN_TOO_LARGE");
  return token;
}

export function decodeToken(token) {
  if (typeof token !== "string" || !/^[\w-]{1,1024}$/.test(token)) return null;
  try {
    const state = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    if (!state || typeof state !== "object" || !["story", "music"].includes(state.mode)) return null;
    if (state.v !== undefined && state.v !== 2) return null;
    if (state.v === 2 && (!REVISION_ID.test(state.rev ?? "") || !/^[0-9a-f]{32}$/.test(state.seed ?? ""))) return null;
    if (state.storyId !== undefined && !CONTENT_ID.test(state.storyId)) return null;
    if (state.firstTrackId !== undefined && !CONTENT_ID.test(state.firstTrackId)) return null;
    if (state.trackId !== undefined && !CONTENT_ID.test(state.trackId)) return null;
    if (state.v === 2 && (!Number.isSafeInteger(state.trackIndex) || state.trackIndex < 1)) return null;
    return state;
  } catch {
    return null;
  }
}
