import { expect, test } from "vitest";
import { POST } from "../app/api/playtest/route";
import { revealBattle } from "../app/battle/reveal";
import { goals } from "../components/battleGoals";
import { resolveBattle, tickDowned } from "../src/engine/core/resolution";
import { useItem } from "../src/engine/core/skills";
import { selectUnit } from "../src/engine/core/battleState";
import { openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { storySchema, type BattleInstruction } from "../src/story/schema";
import { startStory, advance, continueStory } from "../src/story/reader";
import { prepareStoryBattle, prepareStoryScreen } from "../src/story/storyBattle";
import { checkStorySave } from "../src/story/storage";
import { jumpToScene } from "../src/story/playtestJump";
import { skipBattle } from "../src/story/playtestBattle";
import { prepareBattle } from "../src/translate/prepareBattle";
import { memberChoices, setupSchema, type FieldMember } from "../src/translate/storyField";
import { summarizeBattle } from "../src/translate/battleSummary";
import { stories } from "../src/story/catalog";

const now = "2026-12-01T00:00:00Z";
const scene = { chapter: "One", place: "Pass", lines: [{ speaker: null, text: "Halt." }] };
const battle: BattleInstruction = { type: "battle", battle: "hold-the-pass", chapter: 1, victory: "end", defeat: "end" };
const party = [{ character: "ana", protagonist: true as const, unit: "unit_fighter" },
  { character: "bo", unit: "unit_fighter" }];
function source(next = battle) {
  return { id: "tower", title: "Tower", description: "Guard the road.", schema_version: "1.7", party,
    characters: [{ id: "ana", name: "Ana" }, { id: "bo", name: "Bo" }, { id: "lee", name: "Lee" }],
    start: "start", scenes: [{ ...scene, id: "start", next }, { ...scene, id: "end", next: { type: "end", ending: "Done" } }] };
}
const stash = [{id: "bandage", count: 1}, {id: "healing_draught", count: 1}];
const fighters: FieldMember[] = [
  { id: "hero", unit: "unit_fighter", setup: { promotion: "unit_fighter:ranger", weapon: "bow", items: ["bandage", null] } },
  { id: "bo", unit: "unit_fighter", setup: { promotion: "unit_fighter", weapon: "axe", items: [null, "healing_draught"] } },
];
function fight(id="hold-the-pass", members=fighters, level=20) {
  return prepareBattle(id, "story", 4, level, { members, stash, guests: [] })!.initialState!;
}

test("1.7 checks story gear, guest membership, level bounds and previous version gates", () => {
  const valid = source({ ...battle, level: 40 });
  const ok = (input: unknown) => storySchema.safeParse(input).success;
  expect(ok(valid)).toBe(true);
  for (const level of [0, 1.5, 41]) expect(ok(source({ ...battle, level }))).toBe(false);
  const equipped = { ...source(), party: [{ ...party[0], weapon: "bow" }] };
  expect(ok(equipped)).toBe(true);
  for (const draft of [valid, equipped]) expect(ok({ ...draft, schema_version: "1.6" })).toBe(false);
  expect(ok({ ...source(), party: [{ ...party[0], weapon: "staff" }] })).toBe(false);
  expect(ok({ ...source(), party: [{ ...party[0], unit: "unit_villager" }] })).toBe(false);
  expect(ok(source({ ...battle, guests: ["mage"] }))).toBe(false);
  expect(ok(source({ ...battle, battle: "protect-the-villager" }))).toBe(false);
  expect(ok(source({ ...battle, battle: "protect-the-villager", guests: ["villager"] }))).toBe(true);
  const recruit = { type: "recruit", character: "lee", unit: "unit_scout", weapon: "bow" };
  const draft = { ...valid, scenes: [{...valid.scenes[0], remember: [recruit]}, valid.scenes[1]] };
  expect(startStory(storySchema.parse(draft), now).party.at(-1)?.weapon).toBe("bow");
  const oldRecruit = { ...draft.scenes[0], next: battle };
  expect(ok({ ...source(), schema_version: "1.6", scenes: [oldRecruit, draft.scenes[1]] })).toBe(false);
  recruit.weapon = "staff";
  expect(ok(draft)).toBe(false);
});

test("an old partyless story fields the file defaults and nothing from the practice stash", () => {
  const { chapter, ...early } = battle;
  const { party, ...draft } = source(early);
  const story = storySchema.parse({ ...draft, schema_version: "1.1" });
  const state = prepareStoryBattle(story, battle).initialState;
  expect(state.units.filter(u => u.faction === "ally").map(u => u.id)).toEqual(["fighter", "guard", "scout", "mage"]);
  expect(state.stash).toEqual([]);
});

test("a party member cannot take the field ID of a guest or an enemy, even one absent at size one", () => {
  for (const id of ["villager", "bandit_archer"]) {
    const draft = source({ ...battle, battle: "protect-the-villager", guests: ["villager"], lineup: { max: 1 } });
    const invalid = { ...draft, characters: [...draft.characters, { id, name: "New" }],
      party: [...party, { character: id, unit: "unit_monk" }] };
    expect(() => storySchema.parse(invalid)).toThrow(/collision/);
  }
});

test("a size six card has a single hero and seven enemies at the overridden level", () => {
  const next = { ...battle, level: 20, lineup: {max: 6} };
  const screen = prepareStoryScreen(storySchema.parse(source(next)), next).initialState!;
  expect(screen.units.filter(u => u.faction === "ally").map(u => u.name)).toEqual(["You"]);
  expect(screen.units.filter(u => u.faction === "enemy")).toHaveLength(7);
  expect(screen.units.every(u => u.level === 20)).toBe(true);
  const old = prepareStoryBattle(stories[0], battle).initialState;
  expect(old.units.slice(0, 3).map(u => [u.rosterRef, u.weapon?.id])).toEqual([
    ["unit_fighter", "sword"], ["unit_guard", "sword"], ["unit_scout", "bow"],
  ]);
  expect(memberChoices({id: "mage", unit: "unit_mage"}, 5).ref).toBe("unit_class_mage");
});

test("two Fighters carry independent class choices and slots and keep their story ids", () => {
  const s = fight();
  expect(s.units[0]).toMatchObject({ id: "hero", promotedLetters: "RA", weapon: {id: "bow"}, slots: ["bandage", null] });
  expect(s.units[1]).toMatchObject({ id: "bo", promotedLetters: "SL", weapon: {id: "axe"}, slots: [null, "healing_draught"] });
  const result = summarizeBattle({...s, outcome: "victory"});
  expect(result.ok && result.summary.unit_fates).toMatchObject({hero: "standing", bo: "standing"});
  const companions = fight("hold-the-pass", ["wolf", "bear"].map((beast, i) => ({
    id: i ? "bo": "hero", unit: "unit_scout", setup: { promotion: "unit_scout:beastmaster", beast },
  }))).units.filter(u => u.companion);
  expect(companions.map(u => [u.companion!.ownerId, u.name])).toEqual([["hero", "Wolf"], ["bo", "Bear"]]);
});

test("a setup is deferred intact, null is a choice and a bow Scout defaults to Ranger", () => {
  const archer = { id: "hero", unit: "unit_scout", weapon: "bow" };
  expect(memberChoices(archer, 10).promotion?.name).toBe("Ranger");
  expect(memberChoices({ id: "f", unit: "unit_fighter" }, 10).weapon).toBe("axe");
  expect(memberChoices({ id: "hero", unit: "unit_hero_swordsman" }, 10).weapon).toBe("sword");
  expect(memberChoices({...archer, setup: {promotion: null}}, 20).promotion).toBeUndefined();
  const saved = { ...archer, setup: { promotion: "unit_scout:trickster", weapon: "staff" } };
  const copy = structuredClone(saved);
  expect(memberChoices(saved, 10).promotion?.name).toBe("Trickster");
  expect(memberChoices(saved, 5)).toMatchObject({weapon: "bow", promotion: undefined});
  expect(memberChoices(saved, 10).weapon).toBe("staff");
  expect(saved).toEqual(copy);
  const bad = { ...archer, setup: {promotion: "unknown", weapon: "axe"} };
  expect(memberChoices(bad, 10).weapon).toBe("bow");
  expect(bad.setup.weapon).toBe("axe");
  expect(setupSchema.safeParse({items: [null]}).success).toBe(false);
  expect(setupSchema.safeParse({extra: true}).success).toBe(false);
});

test("being down is survivable, a party wipe or hero death ends the battle", () => {
  const s = fight();
  s.units[0].downed = true;
  expect(resolveBattle(s).outcome).toBeNull();
  s.units[1].defeated = true;
  expect(resolveBattle(s).outcome).toBe("defeat");
  const down = fight("slay-the-brute");
  Object.assign(down.units[0], {name: "You", downed: true, hp: 0, downCount: 1});
  expect(goals(down, "lose")).toContain("you die");
  expect(resolveBattle(down).outcome).toBeNull();
  expect(tickDowned({...down, phase: "ally"})).toMatchObject({outcome: "defeat", keyDeathId: "hero"});
});

test("depleted slots stay empty and a retry uses the unspent hand-out", () => {
  const s = fight("hold-the-pass", [fighters[0], {...fighters[1], setup: fighters[0].setup}]);
  expect(s.units[1].slots).toEqual([null, null]);
  const start = startBattle(s, openFormation(s))!;
  const state = selectUnit({...start, phase: "ally"}, "hero");
  state.units[0].hp = 1;
  const spent = useItem(state, "bandage", "hero");
  expect(spent.units[0].slots).toEqual([null, null]);
  expect(retryBattle(start).formation?.board.units[0].slots).toEqual(["bandage", null]);
  expect(prepareBattle("slay-the-brute", "story")!.initialState!.stash).toEqual([]);
});

test("a 1.6 save migrates and character setups survive leaving but not death or a new start", () => {
  const next = {...battle, battle: "the-ember-circle"};
  const draft = source(next);
  const story = storySchema.parse({...draft, scenes: [draft.scenes[0], {...draft.scenes[1], remember: [{type: "leave", character: "bo"}]}]});
  const card = advance(story, startStory(story, now), now);
  const {setups, mode, progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear, ...old} = card;
  expect(checkStorySave(story, {...old, schema_version: "1.6"})).toEqual({ ...card, mode: "easy",
    setups: ["ana", "bo"].map(character => ({ character, setup: { promotion: "unit_fighter" }, loadouts: [] })) });
  const row = {character: "bo", setup: {weapon: "daggers"}, loadouts: [{name: "Reserve", setup: {weapon: "bow"}}]};
  const save = {...card, setups: [row], bag: stash};
  expect(checkStorySave(story, save)).toEqual(save);
  for (const invalid of [[row, row], [{...row, character: "ghost"}]]) {
    expect(checkStorySave(story, {...save, setups: invalid})).toBeNull();
  }
  const result = {outcome: "victory" as const, turns: 3, unit_fates: {}, items_left: []};
  const left = continueStory(story, save, result, now);
  expect(left.party).toHaveLength(1);
  expect(checkStorySave(story, left)?.setups).toEqual([row]);
  expect(left.bag).toEqual(stash);
  const dead = continueStory(story, save, { ...result, unit_fates: {bo: "dead"}, items_used: [{id: "bandage", count: 2}] }, now);
  expect(dead.setups).toEqual([]);
  expect(dead.bag).toEqual([stash[1]]);
  expect(skipBattle(story, save, "victory", 2, [], now).bag).toEqual(stash);
  expect(jumpToScene(story, "end", now)?.setups).toEqual([]);
  expect(startStory(story, now).setups).toEqual([]);
});

test("no ambush roster in a story screen or playtest response before a validated reveal", async () => {
  const next = { ...battle, battle: "bandit-ambush", lineup: {max: 3}, level: 10 };
  const input = source(next);
  const screen = prepareStoryScreen(storySchema.parse(input), next);
  const response = await POST(new Request("http://localhost/api/playtest", {method: "POST", body: JSON.stringify({story: input})}));
  expect(response.status).toBe(200);
  for (const body of [JSON.stringify(screen), await response.text()]) {
    expect(body).not.toMatch(/Bandit Leader|bandit_leader|Bandit Cutthroat|bandit_archer|joins_at|level_offset|"faction": "enemy"/);
  }
  for (const bad of [0, 1.5, 41, "3"]) {
    await expect(revealBattle(next.battle, bad, 10)).rejects.toThrow();
    await expect(revealBattle(next.battle, 3, bad)).rejects.toThrow();
  }
  const enemies = (await revealBattle(next.battle, 3, 10)).units;
  expect(enemies.map(u => u.level)).toEqual([12, 10, 11]);
});
