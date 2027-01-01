import { afterEach, expect, test, vi } from "vitest";
import { stories } from "../src/story/catalog";
import { storySchema, saveSchema } from "../src/story/schema";
import { enterScene } from "../src/story/notes";
import { startStory, choose, continueStory, pendingBattle } from "../src/story/reader";
import { saveStory, loadStory } from "../src/story/storage";
import { prepareStoryScreen } from "../src/story/storyBattle";
import { fieldParty } from "../src/story/lineupBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { selectUnit } from "../src/engine/core/battleState";
import { useItem } from "../src/engine/core/skills";

const story = stories[0];
const now = "2026-12-16T21:00:00.000Z";
const start = startStory(story, now, "easy");
const hold = { ...choose(story, { ...start, line_index: 8 }, "hold", now), line_index: 6 };
const stock = [{ id: "bandage", count: 2 }, { id: "healing_draught", count: 1 }, { id: "smelling_salts", count: 1 }];
function storage(initial?: unknown) {
  let raw = JSON.stringify(initial);
  vi.stubGlobal("local" + "Storage", {
    getItem: () => raw,
    setItem: (_: string, value: string) => { raw = value; },
  });
}
afterEach(() => { vi.unstubAllGlobals(); });

test("starting bag and give entries merge once in order across reloads and re-entry", async () => {
  const draft = structuredClone(story);
  draft.scenes[0].remember = [
    { type: "give", id: "bandage", count: 3 },
    { type: "give", id: "smelling_salts", count: 1 },
    { type: "give", id: "healing_draught", count: 99 },
  ];
  const parsed = storySchema.parse(draft);
  const saved = startStory(parsed, now);
  expect(start.bag).toEqual(stock);
  expect(saved.bag).toEqual([{ id: "bandage", count: 5 }, { id: "healing_draught", count: 99 },
    { id: "smelling_salts", count: 2 }]);
  expect(parsed.bag).toEqual(stock);
  storage();
  await saveStory(saved);
  const loaded = await loadStory(parsed);
  expect(enterScene(parsed, loaded!)).toEqual(saved);
});

test.each([{ id: "missing", count: 1 }, { id: "bandage", count: 0 }])("invalid gift or stack %j", stack => {
  const draft = structuredClone(story);
  expect(saveSchema.safeParse({ ...start, bag: [stack] }).success).toBe(false);
  expect(storySchema.safeParse({ ...draft, bag: [stack] }).success).toBe(false);
  draft.scenes[0].remember = [{ type: "give", ...stack }];
  expect(storySchema.safeParse(draft).success).toBe(false);
});

test.each(["victory", "defeat"] as const)("only Continue commits the bag after %s", async outcome => {
  storage(hold);
  const battle = pendingBattle(story,hold)!;
  const initial = prepareStoryScreen(story,battle).initialState!;
  const fight = fieldParty(story,battle,initial,hold.party,hold.party.map(m => m.character),[],hold.bag);
  fight.units[0].hp = 10;
  fight.phase = "ally";
  const spent = useItem(selectUnit(fight, "hero"), "bandage", "hero");
  expect(spent.units[0].slots![0]).toBeNull();
  expect(fight.units[0].slots![0]).toBe("bandage");
  expect(initial.bag).toEqual([]);
  const reloaded = await loadStory(story);
  expect(reloaded!.bag).toEqual(stock);
  const result = summarizeBattle({ ...spent, outcome });
  if (!result.ok) throw new Error(result.error);
  const save = continueStory(story, hold, result.summary, now);
  await saveStory(save);
  expect((await loadStory(story))?.bag).toEqual([{id:"bandage", count:1},stock[1],stock[2]]);
  expect(startStory(story, now).bag).toEqual(stock);
});

test("an empty story bag replaces any standalone stock, even after the last use", () => {
  const battle = pendingBattle(story,hold)!;
  const base = prepareStoryScreen(story,battle).initialState!;
  const empty = fieldParty(story,battle,base,hold.party,hold.party.map(m => m.character),[],[]);
  expect(empty.stash).toEqual([]);
  expect(empty.units[0].slots).toEqual([null,null]);
  expect(continueStory(story, hold, { outcome: "victory", turns: 8, unit_fates: {}, items_left: [] }, now).bag).toEqual(stock);
  expect(continueStory(story, hold, { outcome:"victory", turns:8, unit_fates:{}, items_used:stock }, now).bag).toEqual([]);
});

test("1.4 stories and saves start empty and preserve prior turns and falls", async () => {
  const { bag, party, ...legacy } = structuredClone(story);
  for (const scene of legacy.scenes) delete scene.picture;
  legacy.scenes[1].remember = legacy.scenes[1].remember?.filter(e => e.type !== "recruit");
  const next = legacy.scenes[1].next;
  if (next.type !== "battle") throw Error("Expected battle");
  delete next.required;
  delete next.lineup;
  legacy.scenes = legacy.scenes.filter(s => !s.id.endsWith("_dead") && s.id !== "hold_victory_player");
  next.victory = [{ if_fallen: "char_aldric", goto: "hold_victory_aldric" },
    { if_fallen: "char_mira", goto: "hold_victory_mira" }, { goto: "hold_victory" }];
  next.cast = { hero: "char_player", knight: "char_aldric", archer: "char_mira" };
  const parsed = storySchema.parse({ ...legacy, schema_version: "1.4" });
  expect(startStory(parsed, now).bag).toEqual([]);
  expect(storySchema.safeParse({ ...story, schema_version: "1.4" }).success).toBe(false);
  const saved = continueStory(story, hold, { outcome: "victory", turns: 8, unit_fates: { char_mira: "down" } }, now, party!.map(m => m.character));
  const { bag: oldBag, party: oldParty, battles, setups, mode, progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear, ...previous } = saved;
  const { lineup, down, dead, ...record } = battles[0];
  storage({ ...previous, battles: [{ ...record, fallen: down }], schema_version: "1.4" });
  expect(await loadStory(story)).toEqual({ ...saved, progress: hold.progress, bag: [] });
});
