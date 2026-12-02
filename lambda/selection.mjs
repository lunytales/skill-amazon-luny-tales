import { createHash, randomBytes } from "node:crypto";
import { GENERAL } from "./calendar.mjs";

export const randomItem = (list) => list[Math.floor(Math.random() * list.length)];

export function selectStory(view, instant, random = Math.random) {
  if (!view.calendar) return randomItem(view.stories);
  const groups = view.calendar.activeAt(instant)
    .map((season) => ({
      stories: view.bySeason.get(season),
      weight: season === GENERAL ? 1 : view.calendar.pesoEstacional
    }))
    .filter(({ stories }) => stories?.length);
  if (!groups.length) return undefined;

  // Rescale equally so even the largest finite weight cannot overflow.
  const scale = groups.reduce((max, { weight }) => Math.max(max, weight), 0);
  const weighted = groups.map(({ stories, weight }) => {
    const unit = weight / scale;
    return { stories, unit, total: stories.length * unit };
  });
  let draw = random() * weighted.reduce((sum, group) => sum + group.total, 0);
  for (const { stories, unit, total } of weighted) {
    if (draw < total) return stories[Math.min(stories.length - 1, Math.floor(draw / unit))];
    draw -= total;
  }
  return weighted.at(-1).stories.at(-1);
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
