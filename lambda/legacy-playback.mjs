import { randomItem } from "./selection.mjs";

const storyClosers = { "cuento-uno": "m-1", "cuento-dos": "m-2", "cuento-tres": "m-3" };
const musicDurationMs = {
  "m-1": 228911, "m-2": 224470, "m-3": 233718, "m-4": 157597,
  "m-5": 227422, "m-6": 233613, "m-7": 233796, "m-8": 150152
};

// These values are the P0 token contract for sessions already in progress.
export function legacyRemainingAfter(state) {
  if (!Object.hasOwn(musicDurationMs, state.trackId)) return undefined;
  return (state.remainingMs ?? 20 * 60 * 1000) - musicDurationMs[state.trackId];
}

export function legacyNextTrack(state) {
  if (state.mode === "story") {
    if (state.step !== "cuento" || !Object.hasOwn(storyClosers, state.storyId)) return null;
    return { step: "cancion", trackId: storyClosers[state.storyId], trackIndex: 2 };
  }

  const remainingMs = legacyRemainingAfter(state);
  if (!(remainingMs > 0)) return null;
  const candidates = Object.keys(musicDurationMs).filter((id) => id !== state.trackId);
  return { trackId: randomItem(candidates), trackIndex: (state.trackIndex ?? 1) + 1, remainingMs };
}
