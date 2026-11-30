const BASE = "https://luma-tales-audio.s3.us-east-2.amazonaws.com";
const VISUAL_BASE = `${BASE}/visuals/audio`;
export const TARGET_MS = 20 * 60 * 1000;
const DEFAULT_TRACK_MS = 3 * 60 * 1000;
export const SHARED_BACKGROUND_IMAGE = `${VISUAL_BASE}/bg.jpg`;
export const MUSIC_ART = `${VISUAL_BASE}/music.jpg`;

export const STORIES = [
  {
    id: "cuento-uno",
    title: "¿Quién vive en la cueva?",
    audioKey: "cuento-uno.mp3",
    songId: "m-1",
    artUrl: `${VISUAL_BASE}/s1.jpg`
  },
  {
    id: "cuento-dos",
    title: "Donde florecen los deseos",
    audioKey: "cuento-dos.mp3",
    songId: "m-2",
    artUrl: `${VISUAL_BASE}/s2.jpg`
  },
  {
    id: "cuento-tres",
    title: "Lira y la lluvia de risas",
    audioKey: "cuento-tres.mp3",
    songId: "m-3",
    artUrl: `${VISUAL_BASE}/s3.jpg`
  }
];

export const MUSIC_TRACKS = [
  { id: "m-1", title: "Música para dormir", audioKey: "m-1.mp3", ms: 228911 },
  { id: "m-2", title: "Música para dormir", audioKey: "m-2.mp3", ms: 224470 },
  { id: "m-3", title: "Música para dormir", audioKey: "m-3.mp3", ms: 233718 },
  { id: "m-4", title: "Música para dormir", audioKey: "m-4.mp3", ms: 157597 },
  { id: "m-5", title: "Música para dormir", audioKey: "m-5.mp3", ms: 227422 },
  { id: "m-6", title: "Música para dormir", audioKey: "m-6.mp3", ms: 233613 },
  { id: "m-7", title: "Música para dormir", audioKey: "m-7.mp3", ms: 233796 },
  { id: "m-8", title: "Música para dormir", audioKey: "m-8.mp3", ms: 150152 }
];

export const MUSIC_BY_ID = new Map(MUSIC_TRACKS.map((t) => [t.id, t]));
export const STORY_BY_ID = new Map(STORIES.map((s) => [s.id, s]));

export const getMusicDurationMs = (trackId) => MUSIC_BY_ID.get(trackId)?.ms ?? DEFAULT_TRACK_MS;
