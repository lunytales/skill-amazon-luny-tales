import { createHash, randomBytes } from "node:crypto";

export const randomItem = (list) => list[Math.floor(Math.random() * list.length)];

export function selectStory(view, instant, random = Math.random) {
  if (!view.calendar) return randomItem(view.stories);
  const groups = view.calendar.activeAt(instant).map((season) => view.bySeason.get(season) ?? []);
  const count = groups.reduce((total, group) => total + group.length, 0);
  let index = Math.floor(random() * count);
  for (const group of groups) {
    if (index < group.length) return group[index];
    index -= group.length;
  }
}

export const createSeed = () => randomBytes(16).toString("hex");
export const seedFromToken = (token) => createHash("sha256").update(token).digest("hex").slice(0, 32);

export function sessionTracks(music, state) {
  const tracks = shuffledTracks(music, state.seed);
  if (!state.firstTrackId) return tracks;
  const index = tracks.findIndex(({ id }) => id === state.firstTrackId);
  if (index > 0) tracks.unshift(...tracks.splice(index, 1));
  return tracks;
}

export function shuffledTracks(items, seed) {
  const list = [...items];
  for (let index = list.length - 1; index > 0; index--) {
    const value = createHash("sha256").update(seed).update(String(index)).digest().readUInt32BE();
    const swap = value % (index + 1);
    [list[index], list[swap]] = [list[swap], list[index]];
  }
  return list;
}
