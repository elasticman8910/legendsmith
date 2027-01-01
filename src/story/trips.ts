import { layout } from "./mapLayout";
import { daysBetween, knownAtStart, knownFromScene, neighbours, startPlace, storyPlaces } from "./places";
import { dusk, fillBoard, type Notice } from "./quests";
import type { SavedStory, Story } from "./schema";

export function waitingAt(story: Story, save: SavedStory) {
  if (save.finished || !save.place) return;
  const at = story.scenes.find(s => s.id === save.scene_id)?.at;
  return at !== save.place ? at : undefined;
}

// Only descend towards the destination. Memoizing the best suffix keeps
// the file order of equally familiar paths without enumerating every path.
export function way(story: Story, from: string, to: string, known: string[]) {
  const cache = new Map<string, string[]>();
  const count = (path: string[]) => path.filter(id => known.includes(id)).length;
  function visit(id: string): string[] {
    if (id === to) return [];
    const saved = cache.get(id);
    if (saved) return saved;
    const distance = daysBetween(story, id, to)!;
    let best: string[] = [];
    for (const n of neighbours(story, id)) {
      if (daysBetween(story, n.id, to) !== distance - 1) continue;
      const path = [n.id, ...visit(n.id)];
      if (!best.length || count(path) > count(best)) best = path;
    }
    cache.set(id, best);
    return best;
  }
  return visit(from);
}

export function repairTravel(story: Story, save: SavedStory, entered: Set<string>): SavedStory {
  const start = startPlace(story);
  const valid = new Set(storyPlaces(story).map(p => p.id));
  const clean = (ids: string[]) => [...new Set(ids.filter(id => valid.has(id)))];
  const { place, known, visited, map, trips, ...rest } = save;
  if (!start) {
    if (rest.quests.board.some(o => o.at)) {
      rest.quests = { ...rest.quests, board: rest.quests.board.map(({ at, ...o }) => o) };
    }
    return trips?.length ? { ...rest, trips } : rest;
  }
  const current = story.scenes.find(s => s.id === save.scene_id)?.at ?? start.id;
  const here = place && valid.has(place) ? place : current;
  const board = save.quests.board.map(o => o.at && !valid.has(o.at) ? { ...o, at: undefined } : o);
  const revealed = story.scenes.filter(s => entered.has(s.id)).flatMap(s => knownFromScene(story, s));
  const visits = clean([start.id, ...visited ?? [], here]);
  return { ...rest, quests: { ...rest.quests, board }, place: here, visited: visits, map: layout(story, map),
    known: clean([...known ?? [], ...knownAtStart(story).map(p => p.id), ...revealed.map(p => p.id), ...visits, current]),
    trips: (trips ?? []).map(t => valid.has(t.to) ? t : { ...t, to: current }) };
}

export function travel(story: Story, save: SavedStory, to: string, now: string, pool?: Notice[], together = false): SavedStory {
  if (!save.place || save.place === to || (!together && !save.known?.includes(to))) return save;
  const path = way(story, save.place, to, save.known ?? []);
  const days = path.length;
  if (!days) return save;
  const trip = { day: save.day, days, to, ...(together && { story: true as const }) };
  let quests = save.quests;
  for (let i = 0; i < days; i++) quests = dusk(quests);
  const resting = save.resting.flatMap(({ character, fate, left }) => {
    if (!together) return [{ character, fate, left, behind: true as const }];
    return left > days ? [{ character, fate, left: left - days }] : [];
  });
  const next = { ...save, day: save.day + days, place: to, resting, quests, updated_at: now,
    known: [...new Set([...save.known ?? [], ...path])], visited: [...new Set([...save.visited ?? [], to])],
    trips: [...save.trips ?? [], trip] };
  return pool ? { ...next, quests: fillBoard(next, quests.chapter, pool, story) } : next;
}

export function arrive(story: Story, save: SavedStory, scene: Story["scenes"][number]): SavedStory {
  if (!scene.at) return save;
  const here = save.place ? travel(story, save, scene.at, save.updated_at, undefined, true)
    : repairTravel(story, save, new Set([scene.id]));
  return { ...here, known: [...new Set([...here.known ?? [], ...knownFromScene(story, scene).map(p => p.id)])] };
}
