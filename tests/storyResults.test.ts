import { afterEach, expect, test, vi } from "vitest";
import { stories } from "../src/story/catalog";
import { deleteNote, editNote } from "../src/story/notes";
import { advance, choose, continueStory, endingRecap, fitsStory, pendingBattle, startStory } from "../src/story/reader";
import { storySchema, saveSchema, type SavedStory } from "../src/story/schema";
import { loadStory } from "../src/story/storage";
import { prepareStoryBattle } from "../src/story/storyBattle";
import { prepareBattle } from "../src/translate/prepareBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { endPhase } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { fieldParty } from "../src/story/lineupBattle";
import { goals } from "../components/battleGoals";

const story = stories[0];
const now = "2026-12-16T12:00:00.000Z";
const hold = choose(story, { ...startStory(story, now), line_index: 8 }, "hold", now);
const card = { ...hold, line_index: 6 };
const instruction = pendingBattle(story, card)!;
const victory = { outcome: "victory", turns: 8, unit_fates: { char_mira: "down" } } as const;
const fall = { chapter: 1, text: "Was struck down in the battle at Hold the Pass." };

function history(save: SavedStory, character: string) {
  const note = save.notes.find(n => n.kind === "person" && n.character_id === character);
  return note?.kind === "person" ? note.history : undefined;
}

afterEach(() => { vi.unstubAllGlobals(); });

test.each([
  { cast: { grunt_1: "char_mira" } }, { cast: { missing: "char_mira" } },
  { cast: { hero: "unknown" } }, { chapter: 0 }, { chapter: undefined },
  { defeat: [] }, { defeat: [{ if_down: "char_player", goto: "hold_defeat" }] },
  { defeat: [{ goto: "hold_defeat" }, { goto: "gate" }] },
  { defeat: [{ if_down: "unknown", goto: "gate" }, { goto: "hold_defeat" }] },
  { defeat: [{ if_down: "char_mira", goto: "unknown" }, { goto: "hold_defeat" }] },
])("rejects invalid cast, chapter or route %j", change => {
  const draft = structuredClone(story);
  Object.assign(draft.scenes[1].next, change);
  expect(storySchema.safeParse(draft).success).toBe(false);
});

test("cast names apply only to this story battle, including the player's name", () => {
  const renamed = structuredClone(story);
  renamed.characters[0].name = "Other";
  const s = prepareStoryBattle(renamed, instruction).initialState;
  expect(s.units.slice(0, 3).map(u => u.name)).toEqual(["You", "Ser Aldric", "Mira"]);
  expect(goals(s, "lose")).toBe("you die or all party members are out");
  expect(s.rules.defeat_rule).toBe("downed");
  const standalone = prepareBattle("hold-the-pass")!.initialState!;
  expect(standalone.units.slice(0, 3).map(u => u.name)).toEqual(["Fighter", "Guard", "Scout"]);
  expect(goals(standalone, "lose")).toBe("");
});

test.each([
  { knight: "standing", archer: "standing", scene: "hold_victory", down: [] },
  { knight: "down", archer: "standing", scene: "hold_victory_aldric", down: ["char_aldric"] },
  { knight: "standing", archer: "down", scene: "hold_victory_mira", down: ["char_mira"] },
  { knight: "down", archer: "down", scene: "hold_victory_aldric", down: ["char_aldric", "char_mira"] },
] as const)("victory routes $down to $scene and replays it", ({ knight, archer, scene, down: fallen }) => {
  const before = structuredClone(card);
  const result = { ...victory, unit_fates: { char_aldric: knight, char_mira: archer, hero: "standing", grunt_1: "dead" } as const };
  const entered = continueStory(story, card, result, now);
  expect(card).toEqual(before);
  expect(entered).toMatchObject({ scene_id: scene, line_index: 0,
    battles: [{ scene_id: "hold", outcome: "victory", turns: 8, down: fallen, dead: [] }] });
  expect(fitsStory(story, entered)).toBe(true);
  expect(fitsStory(story, { ...entered, scene_id: scene === "hold_victory" ? "hold_victory_mira" : "hold_victory" })).toBe(false);
  for (const id of fallen) expect(history(entered, id)?.filter(h => h.text === fall.text)).toEqual([fall]);
  expect(entered.notes.find(n => n.id === "bell")).toMatchObject({ status: "done" });
  let end = entered;
  for (let i = 0; i < 4 && !end.finished; i++) end = advance(story, end, now);
  expect(end.finished).toBe(true);
  expect(endingRecap(story, end)?.text).toContain("Nobody knows who sent them.");
  expect(fitsStory(story, saveSchema.parse(end) as SavedStory)).toBe(true);
});

test("an actual idle defeat records turns and cast fates and can take a conditional defeat exit", () => {
  const draft = structuredClone(story);
  Object.assign(draft.scenes[1].next, { defeat: [
    { if_down: "char_player", goto: "gate" }, { goto: "hold_defeat" },
  ] });
  const parsed = storySchema.parse(draft);
  const base = prepareStoryBattle(parsed, instruction).initialState;
  let s = fieldParty(parsed, instruction, base, parsed.party!, parsed.party!.map(m => m.character), [], [], "easy");
  for (let i = 0; i < 140 && !s.outcome; i++) {
    const next = nextEnemyAction(s);
    s = next === s ? endPhase(s) : next;
  }
  const result = summarizeBattle(s);
  if (!result.ok) throw new Error(result.error);
  expect(result.summary.key_events.find(e => e.unit_id === "hero")?.detail).toMatch(/^went down to/);
  const saved = continueStory(parsed, { ...card, mode: "easy" }, result.summary, now);
  expect(saved.scene_id).toBe("gate");
  expect(saved.battles[0]).toMatchObject({ outcome: "defeat", turns: 5, down: ["char_player", "char_aldric", "char_mira"] });
  expect(fitsStory(parsed, saved)).toBe(true);
  expect(history(saved, "char_player")).toEqual([fall]);
});

test("a locked person's history gets exactly one entry, and deletion is respected", async () => {
  const locked = editNote(card, "char_mira", { name: "Scout", text: "My words" });
  const saved = continueStory(story, locked, victory, now);
  expect(history(saved, "char_mira")).toEqual([fall]);
  expect(saved.notes.find(n => n.id === "char_mira")).toMatchObject({ name: "Scout", text: "My words", locked: true });
  expect(continueStory(story, saved, victory, now)).toBe(saved);
  vi.stubGlobal("local" + "Storage", { getItem: () => JSON.stringify(saved) });
  expect(await loadStory(story)).toEqual(saved);
  const deleted = continueStory(story, deleteNote(card, "char_mira"), victory, now);
  expect(history(deleted, "char_mira")).toBeUndefined();
  expect(deleted.scene_id).toBe("hold_victory_mira");
});

test.each(["1.2", "1.3"])("legacy %s record has no falls and retains the default route", async version => {
  const base = continueStory(story, card, { ...victory, unit_fates: {} }, now);
  const { bag, party, setups, mode, progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear, ...old } = base;
  const { pins, attempted_pins, ...rest } = old;
  const legacy = { ...(version === "1.2" ? rest : old), schema_version: version,
    battles: [{ scene_id: "hold", outcome: "victory" }] };
  vi.stubGlobal("local" + "Storage", { getItem: () => JSON.stringify(legacy) });
  const loaded = await loadStory(story);
  expect(loaded).toEqual({ ...base, progress: card.progress, mode: "easy", bag: [], pins: version === "1.2" ? [] : pins,
    attempted_pins: version === "1.2" ? [] : attempted_pins,
    battles: [{ ...legacy.battles[0], turns: null, down: [], dead: [], lineup: story.party!.map(m => m.character) }] });
});

test("rejects mismatched, duplicate or uncast falls and invalid turns", async () => {
  const saved = continueStory(story, card, victory, now);
  for (const change of [{ down: [] }, { down: ["char_mira", "char_mira"] },
    { down: ["char_mira", "missing"] }, { turns: 0 }, { turns: 2.5 }]) {
    const data = { ...saved, battles: [{ ...saved.battles[0], ...change }] };
    vi.stubGlobal("local" + "Storage", { getItem: () => JSON.stringify(data) });
    expect(await loadStory(story)).toBeNull();
  }
});
