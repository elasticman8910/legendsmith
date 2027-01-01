import { expect, test } from "vitest";
import { POST } from "../app/api/playtest/route";
import {
  daysBetween, isCarried, knownAtStart, knownFromScene, neighbours,
  scenePicture, scenePlace, sceneSpot, startPlace, storyPlaces,
} from "../src/story/places";
import { pasteStory, turnText, withOpenEnds } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { advance, currentLine, currentScene, earlierLines, ending, fitsStory, startStory } from "../src/story/reader";
import { storySchema, type Story } from "../src/story/schema";
import chapters from "./fixtures/chapters.json";
import raw from "./fixtures/places.json";
import ridge from "./fixtures/ridge.json";

const now = "2026-01-01T00:00:00Z";
const story = storySchema.parse(raw);
const [oak, road, town, mine] = raw.places;
const [first, last] = raw.scenes;
const gate = town.spots![0];
const plain = {
  ...raw, places: undefined,
  scenes: raw.scenes.map(({ at, spot, carried, picture, remember, ...scene }) => ({
    ...scene, remember: remember?.filter(entry => entry.type !== "reveal"),
  })),
};
const without = storySchema.parse(plain);

test("1.11 keeps chapter endings, reactions, pins, encounters, talk and party checks", () => {
  for (const file of [chapters, ridge]) {
    expect(storySchema.parse({ ...file, schema_version: "1.11" }).scenes).toEqual(storySchema.parse(file).scenes);
  }
  const bad = structuredClone(ridge);
  bad.scenes[0].next.talk!.start[0].speaker = "stranger";
  expect(storySchema.safeParse({ ...bad, schema_version: "1.11" }).success).toBe(false);
});

test("look up the start, scene and spot and keep the original place label", () => {
  expect(storyPlaces(story)).toEqual(raw.places);
  expect(startPlace(story)).toEqual(oak);
  expect(scenePlace(story, story.scenes[1])).toEqual(town);
  expect(sceneSpot(story, story.scenes[1])).toEqual(gate);
  expect(sceneSpot(story, story.scenes[0])).toBeUndefined();
  expect(story.scenes[0].place).toBe("Under the branches at dusk");
  expect(storyPlaces(without)).toEqual([]);
  expect(startPlace(without)).toBeUndefined();
  expect(knownAtStart(without)).toEqual([]);
  expect(knownFromScene(without, without.scenes[0])).toEqual([]);
});

test("carried is opt-in and a scene picture takes priority over its place picture", () => {
  const [opening, arrival] = story.scenes;
  expect(isCarried(opening)).toBe(false);
  expect(isCarried(arrival)).toBe(true);
  expect(scenePicture(story, opening)).toBe("oak_at_dusk");
  expect(scenePicture(story, arrival)).toBe("gate_2");
  expect(scenePicture(story, { ...opening, at: road.id })).toBeUndefined();
});

test("a scene can name a picture without any places", () => {
  const picture = "a".repeat(40);
  const file = storySchema.parse({ ...plain, scenes: [{ ...plain.scenes[0], picture }, plain.scenes[1]] });
  expect(scenePicture(file, file.scenes[0])).toBe(picture);
  expect(scenePicture(file, file.scenes[1])).toBeUndefined();
});

test("links count both ways, once each, and days take the shortest route even through unknown places", () => {
  expect(neighbours(story, oak.id)).toEqual([road]);
  expect(neighbours(story, road.id)).toEqual([oak, town]);
  expect(neighbours(story, town.id)).toEqual([road, mine]);
  expect(daysBetween(story, oak.id, oak.id)).toBe(0);
  expect(daysBetween(story, oak.id, road.id)).toBe(1);
  expect(knownAtStart(story)).not.toContainEqual(town);
  expect(daysBetween(story, oak.id, town.id)).toBe(2);
  expect(daysBetween(story, oak.id, mine.id)).toBe(3);
  expect(daysBetween(story, mine.id, oak.id)).toBe(3);
  const shortcut = storySchema.parse({ ...raw, places: [{ ...oak, near: [road.id, mine.id] }, road, town, mine] });
  expect(daysBetween(shortcut, oak.id, mine.id)).toBe(1);
  expect(neighbours(shortcut, oak.id)).toEqual([road, mine]);
});

test("initial knowledge is separate from what each scene reveals", () => {
  expect(knownAtStart(story)).toEqual([oak, mine]);
  expect(knownFromScene(story, story.scenes[0])).toEqual([oak, town]);
  expect(knownFromScene(story, story.scenes[1])).toEqual([town]);
});

function refuses(input: unknown, message: string) {
  const result = storySchema.safeParse(input);
  if (result.success) throw Error("Expected rejection for " + message);
  expect(result.error.issues.map(issue => issue.message).join(" ")).toContain(message);
}

test.each(Array.from({ length: 11 }, (_, i) => "1." + i))("%s refuses each new field independently", schema_version => {
  const old = { ...plain, schema_version };
  const scene = plain.scenes[0];
  for (const extra of [{ at: oak.id }, { spot: gate.id }, { carried: true }, { picture: "lantern" },
    { remember: [{ type: "reveal", place: mine.id }] }]) {
    refuses({ ...old, scenes: [{ ...scene, ...extra }, plain.scenes[1]] }, "require story version 1.11");
  }
  refuses({ ...old, places: raw.places }, "require story version 1.11");
});

test("place counts, ids, links, connectivity and shops are checked even for unvisited places", () => {
  const more = Array.from({ length: 9 }, (_, i) => ({ ...mine, id: "mine" + i }));
  expect(storySchema.safeParse({ ...raw, places: [...raw.places, ...more.slice(1)] }).success).toBe(true);
  refuses({ ...raw, places: [] }, "at least 2");
  refuses({ ...raw, places: [oak] }, "at least 2");
  refuses({ ...raw, places: [...raw.places, ...more] }, "at most 12");
  refuses({ ...raw, places: [...raw.places, mine] }, "unique id");
  const change = (fields: object) => ({ ...raw, places: [oak, road, town, { ...mine, ...fields }] });
  refuses(change({ near: [mine.id] }), "cannot link to itself");
  refuses(change({ near: ["missing"] }), "Unknown place missing");
  refuses(change({ near: [] }), "No links lead from hollow_oak to mine");
  refuses(change({ shop: true }), "Only a town");
  for (const fields of [{ name: " " }, { name: "x".repeat(25) }, { known: 1 }, { kind: "sea" }, { extra: true }]) {
    expect(storySchema.safeParse(change(fields)).success).toBe(false);
  }
  refuses({ ...raw, places: [oak, road, { ...town, shop: false }, mine] }, "Use true");
});

test("hills is a place kind and unknown kinds list all seven choices", () => {
  const withKind = (kind: string) => ({ ...raw, places: [{ ...oak, kind }, road, town, mine] });
  expect(storySchema.parse(withKind("hills")).places?.[0].kind).toBe("hills");
  refuses(withKind("marsh"), "Use woods, road, river, mine, farmland, town or hills for a place.");
});

test("directions use the eight compass points relative to the actual starting place", () => {
  for (const direction of ["n", "ne", "e", "se", "s", "sw", "w", "nw"]) {
    const places = [oak, { ...road, direction }, town, mine];
    expect(storySchema.parse({ ...raw, places }).places).toEqual(places);
  }
  refuses({ ...raw, places: [road, { ...oak, direction: "s" }, town, mine] }, "start place hollow_oak");
  refuses({ ...raw, places: [oak, { ...road, direction: "north" }, town, mine] }, "for a direction");
});

test("place and scene pictures require exact ids without whitespace or paths", () => {
  for (const picture of ["", "x".repeat(41), "Oak", "oak dusk", " oak", "oak\n", "oak.jpg", "a/b", "oak-1"]) {
    refuses({ ...raw, places: [{ ...oak, picture }, road, town, mine] }, "picture id");
    refuses({ ...raw, scenes: [{ ...first, picture }, last] }, "picture id");
  }
});

test("spots are local, with strict names and at most six per place", () => {
  const change = (spots: unknown[]) => ({ ...raw, places: [{ ...oak, spots }, road, town, mine] });
  const spots = Array.from({ length: 7 }, (_, i) => ({ ...gate, id: "gate" + i }));
  expect(storySchema.safeParse(change([gate, ...spots.slice(0,5)])).success).toBe(true);
  refuses(change([gate, gate]), "unique id");
  refuses(change(spots), "at most 6");
  for (const name of ["", "x".repeat(25)]) expect(storySchema.safeParse(change([{ ...gate, name }])).success).toBe(false);
});

test("each scene must use an existing place and a spot belonging to it", () => {
  const change = (fields: object) => ({ ...raw, scenes: [{ ...first, ...fields }, last] });
  refuses(change({ at: undefined }), "needs a place id");
  refuses(change({ at: "nowhere" }), "Unknown place nowhere");
  refuses(change({ spot: gate.id }), "Unknown spot gate at hollow_oak");
  refuses(change({ remember: [{ type: "reveal", place: "lost" }] }), "Cannot reveal unknown place lost");
  expect(storySchema.safeParse(change({ place: undefined })).success).toBe(false);
  refuses(change({ carried: false }), "Use true for carried");
  for (const extra of [{ at: oak.id }, { spot: gate.id }, { carried: true }]) {
    refuses({ ...plain, scenes: [{ ...plain.scenes[0], ...extra }, plain.scenes[1]] }, "List places");
  }
  refuses({ ...plain, scenes: [{ ...plain.scenes[0], remember: first.remember }, plain.scenes[1]] }, "Cannot reveal");
});

test("a pack adds a spot, link, direction and picture and appends another place", () => {
  const stored = pasteStory(JSON.stringify(raw), null).story;
  const fields = { id: "fields", name: "Barley Fields", kind: "farmland" };
  const updated = { ...town, spots: [gate, { id: "market", name: "The Market" }], near: [fields.id], direction: "ne" };
  const pictured = { ...road, picture: "bridge" };
  const result = pasteStory(JSON.stringify({ places: [updated, pictured, fields] }), stored);
  expect(result).toMatchObject({ added: 0, replaced: 0 });
  expect(storySchema.parse(result.story).places).toEqual([oak, pictured, updated, mine, fields]);
  expect(stored.places).toEqual(raw.places);
});

test("packs cannot clear, delete, rename or reclassify places", () => {
  for (const places of [[], null, [null], [{ id: town.id, remove: true }], [{ ...town, name: "Elsewhere" }],
    [{ ...town, kind: "river" }], [road, road]]) {
    expect(() => pasteStory(JSON.stringify({ places }), raw)).toThrow();
  }
});

async function check(input: unknown) {
  const response = await POST(new Request("http://localhost/api/playtest", {
    method: "POST", body: JSON.stringify({ story: input }),
  }));
  return response.json();
}

test("the server checks the same links and gives an open end its source place without a spot", async () => {
  const partial = { ...raw, scenes: [first, { ...last, next: { type: "goto", scene: "beyond" } }] };
  const result = await check(partial);
  expect(result.ok).toBe(true);
  expect(result.openEnds).toEqual(["beyond"]);
  expect(result.story.scenes[2]).toMatchObject({ at: town.id, place: last.place, chapter: last.chapter });
  for (const field of ["spot", "carried", "picture"]) expect(result.story.scenes[2]).not.toHaveProperty(field);
  expect(withOpenEnds(partial).story).toEqual({ ...result.story, id: raw.id });
  const broken = await check({ ...partial, places: [oak, road, town, { ...mine, near: [] }] });
  expect(broken.ok).toBe(false);
  expect(broken.errors).toContain("No links lead from hollow_oak to mine.");
  const invalid = await check({ ...partial, scenes: [{ ...first, picture: "Oak!" }, last] });
  expect(invalid.ok).toBe(false);
  expect(invalid.errors[0]).toContain("picture id");
});

test("Copy my turn includes location and travel only in mapped stories", () => {
  const copy = (file: Story, id: string) => turnText(file, jumpToScene(file, id, now)!, []);
  const turn = (file: Story, id: string) => JSON.parse(copy(file, id).split("\n").slice(1).join("\n"));
  const places = raw.places.map(({ picture, ...place }) => place);
  expect(turn(story, last.id)).toEqual({ ...turn(without, last.id), places, at: town.id, spot: gate.id,
    day: 3, party_at: town.id, known: [oak.id, mine.id, town.id, road.id], days_travelled: 2,
    days_from_party: places.map(({ id }, i) => ({ id, days: [2, 1, 0, 1][i] })) });
  expect(turn(story, last.id).places[1].direction).toBe("n");
  const illustrated = storySchema.parse({ ...plain, scenes: [plain.scenes[0], { ...plain.scenes[1], picture: "gate" }] });
  expect(copy(illustrated, last.id)).toBe(copy(without, last.id));
  expect(turn(story, first.id)).not.toHaveProperty("spot");
  for (const field of ["places", "at", "spot"]) expect(turn(without, last.id)).not.toHaveProperty(field);
  expect(copy(without, last.id)).toEqual(copy({ ...without, schema_version: "1.10" }, last.id));
});

test("reading, pins, Jump and the 1.17 save match apart from travel", () => {
  function withoutTravel({ place, known, visited, map, trips, day, ...save }: ReturnType<typeof startStory>) {
    return { ...save, day: day - (trips ?? []).reduce((n, t) => n + t.days, 0) };
  }
  function read(file: Story) {
    let save = startStory(file, now);
    const steps = [];
    for (let i = 0; i < 4; i++) {
      expect(fitsStory(file, save)).toBe(true);
      steps.push({ place: currentScene(file, save).place, line: currentLine(file, save),
        earlier: earlierLines(file, save), ending: ending(file, save), save: withoutTravel(save) });
      save = advance(file, save, now);
    }
    expect(save).toMatchObject({ schema_version: "1.17", finished: true });
    return steps;
  }
  expect(read(story)).toEqual(read(without));
  expect(withoutTravel(jumpToScene(story, last.id, now)!)).toEqual(jumpToScene(without, last.id, now));
});
