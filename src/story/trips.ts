import { closeRoad, meetOnRoad } from "./road";
import { layout } from "./mapLayout";
import { sceneSpot, scenePlace, daysBetween, knownAtStart, knownFromScene, neighbours, startPlace, storyPlaces } from "./places";
import { dusk, fillBoard, type Notice } from "./quests";
import type { SavedStory, Story } from "./schema";

// The star is reachable even when no previous scene revealed its place.
export function onMap(story: Story, save: SavedStory, id: string) {
  return save.known?.includes(id) || (!!save.after && waitingAt(story, save) === id);
}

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
    known: clean([...known ?? [], ...knownAtStart(story).map(p => p.id), ...revealed.map(p => p.id), ...visits, ...(save.after ? [] : [current])]),
    trips: (trips ?? []).map(t => valid.has(t.to) ? t : { ...t, to: current }) };
}

export function travel(story: Story, save: SavedStory, to: string, now: string, pool?: Notice[], kind: "map" | "sent" | "story" = "map"): SavedStory {
  const together = kind === "story";
  if (!save.place || save.place === to || (!together && !onMap(story, save, to))) return save;
  const path = way(story, save.place, to, save.known ?? []);
  const days = path.length;
  if (!days) return save;
  save = closeRoad(save);
  const trip = { day: save.day, days, to, ...(kind === "sent" && save.random_encounters && {sent:true as const}), ...(together && { story: true as const }) };
  let quests = save.quests;
  for (let i = 0; i < days; i++) quests = dusk(quests);
  // Story travel reunites the party, but neither kind of trip is rest.
  const resting = save.resting.map(({ character, fate, left }) =>
    ({ character, fate, left, ...(!together && { behind: true as const }) }));
  const next = { ...save, day: save.day + days, place: to, resting, quests, updated_at: now,
    known: [...new Set([...save.known ?? [], ...path])], visited: [...new Set([...save.visited ?? [], to])],
    trips: [...save.trips ?? [], trip] };
  if (pool) next.quests = fillBoard(next, quests.chapter, pool, story);
  return kind === "map" && next.random_encounters ? meetOnRoad(story, next, pool) : next;
}

export function arrive(story: Story, save: SavedStory, scene: Story["scenes"][number]): SavedStory {
  if (!scene.at) return save;
  const here = save.place ? travel(story, save, scene.at, save.updated_at, undefined, "story")
    : repairTravel(story, save, new Set([scene.id]));
  return { ...here, known: [...new Set([...here.known ?? [], ...knownFromScene(story, scene).map(p => p.id)])] };
}

const bearings = { n: "north", ne: "northeast", e: "east", se: "southeast",
  s: "south", sw: "southwest", w: "west", nw: "northwest" };

export function direction(story: Story, save: Pick<SavedStory, "map" | "place">, to: string) {
  const from = save.map?.find(p => p.id === save.place);
  const end = save.map?.find(p => p.id === to);
  if (!from || !end || from === end) return "";
  // Several places due east or west may have been spread over adjacent rows.
  const given = story.places?.find(p => p.id === to)?.direction;
  if (given && save.place === startPlace(story)?.id) return bearings[given];
  const vertical = end.row < from.row ? "north" : end.row > from.row ? "south" : "";
  return vertical + (end.column < from.column ? "west" : end.column > from.column ? "east" : "");
}

export function travelHint(story: Story, save: SavedStory) {
  const to = waitingAt(story, save);
  if (!to) return;
  const scene = story.scenes.find(s => s.id === save.scene_id)!;
  const length = daysBetween(story, save.place!, to)!;
  const days = length === 1 ? "1 day" : length + " days";
  const reason = save.line_index < scene.lines.length ? undefined : scene.next.type;
  const detail = save.after ? sceneSpot(story, scene)?.name :
    reason === "battle" ? "A battle is ahead there" :
    reason === "choices" ? "A choice waits there" :
    reason === "chapter_end" ? "The chapter ends there" : "The scene is not over";
  return { place: scenePlace(story, scene)!.name, days,
    description: [detail, (days + " " + direction(story, save, to)).trim()].filter(Boolean).join(" · ") };
}
