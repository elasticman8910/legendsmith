import { z } from "zod";
import type { Story } from "./schema";

const id = z.string().trim().min(1);
const name = z.string().trim().min(1).max(24, "Keep place and spot names to 24 characters.");
export const pictureId = z.string().regex(/^[a-z0-9_]{1,40}$/,
  "Use 1 to 40 lowercase letters, digits or underscores for a picture id.");
const place = z.strictObject({
  id, name,
  kind: z.enum(["woods", "road", "river", "mine", "farmland", "town", "hills"], {
    error: "Use woods, road, river, mine, farmland, town or hills for a place.",
  }),
  near: z.array(id).optional(),
  known: z.boolean().optional(),
  shop: z.literal(true, { error: "Use true for a shop or leave it out." }).optional(),
  direction: z.enum(["n", "ne", "e", "se", "s", "sw", "w", "nw"], {
    error: "Use n, ne, e, se, s, sw, w or nw for a direction.",
  }).optional(),
  picture: pictureId.optional(),
  spots: z.array(z.strictObject({ id, name })).max(6, "A place has at most 6 spots.").optional(),
});
export const placesSchema = z.array(place)
  .min(2, "List at least 2 places or leave places out.")
  .max(12, "A story has at most 12 places.");

type Scene = Story["scenes"][number];

export function storyPlaces(story: Story) {
  return story.places ?? [];
}

export function scenePlace(story: Story, scene: Scene) {
  return storyPlaces(story).find(p => p.id === scene.at);
}

export function sceneSpot(story: Story, scene: Scene) {
  return scenePlace(story, scene)?.spots?.find(s => s.id === scene.spot);
}

export function isCarried(scene: Scene) {
  return scene.carried === true;
}

export function scenePicture(story: Story, scene: Scene) {
  return scene.picture ?? scenePlace(story, scene)?.picture;
}

export function startPlace(story: Story) {
  const start = story.scenes.find(s => s.id === story.start);
  return start && scenePlace(story, start);
}

export function neighbours(story: Story, from: string) {
  const places = storyPlaces(story);
  const here = places.find(p => p.id === from);
  return places.filter(p => here?.near?.includes(p.id) || p.near?.includes(from));
}

// Walking the map in insertion order visits all places one day away before the next day.
function distances(story: Story, from: string) {
  const days = new Map([[from, 0]]);
  for (const [current, distance] of days) {
    for (const next of neighbours(story, current)) {
      if (!days.has(next.id)) days.set(next.id, distance + 1);
    }
  }
  return days;
}

export function daysBetween(story: Story, from: string, to: string) {
  if (!storyPlaces(story).some(p => p.id === from)) return undefined;
  return distances(story, from).get(to);
}

export function knownAtStart(story: Story) {
  const start = startPlace(story);
  return storyPlaces(story).filter(p => p === start || p.known);
}

export function knownFromScene(story: Story, scene: Scene) {
  const known = new Set([scene.at]);
  for (const entry of scene.remember ?? []) {
    if (entry.type === "reveal") known.add(entry.place);
  }
  return storyPlaces(story).filter(p => known.has(p.id));
}

export function validatePlaces(story: Story, report: (message: string) => void) {
  if (story.schema_version !== "1.11") {
    if (story.places || story.scenes.some(s =>
      s.at || s.spot || s.carried || s.picture || s.remember?.some(e => e.type === "reveal"))) {
      report("Places, at, spot, carried, picture and reveal require story version 1.11.");
    }
    return;
  }

  const places = storyPlaces(story);
  const ids = new Set(places.map(p => p.id));
  if (ids.size !== places.length) report("Give each place a unique id.");
  for (const p of places) {
    if (p.shop && p.kind !== "town") report("Only a town can have a shop. Check " + p.id + ".");
    if (p.spots && new Set(p.spots.map(s => s.id)).size !== p.spots.length) {
      report("Give each spot in " + p.id + " a unique id.");
    }
    for (const link of p.near ?? []) {
      if (link === p.id) report("Place " + p.id + " cannot link to itself.");
      if (!ids.has(link)) report("Unknown place " + link + " linked from " + p.id + ".");
    }
  }

  for (const scene of story.scenes) {
    if (!story.places) {
      if (scene.at || scene.spot || scene.carried) {
        report("List places before using at, spot or carried in " + scene.id + ".");
      }
    } else if (!scene.at) report("Scene " + scene.id + " needs a place id in at.");
    else if (!ids.has(scene.at)) report("Unknown place " + scene.at + " in " + scene.id + ".");
    else if (scene.spot && !sceneSpot(story, scene)) {
      report("Unknown spot " + scene.spot + " at " + scene.at + " in " + scene.id + ".");
    }
    for (const entry of scene.remember ?? []) {
      if (entry.type === "reveal" && !ids.has(entry.place)) {
        report("Cannot reveal unknown place " + entry.place + " in " + scene.id + ".");
      }
    }
  }
  const start = startPlace(story);
  if (!start) return;
  if (start.direction) report("Remove direction from the start place " + start.id + ".");
  const reached = distances(story, start.id);
  for (const p of places) {
    if (!reached.has(p.id)) report("No links lead from " + start.id + " to " + p.id + ".");
  }
}
