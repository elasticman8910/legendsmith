import { passAtDusk18 } from "./fixtures/passAtDusk";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import Prepare from "../components/Prepare";
import { openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { stories } from "../src/story/catalog";
import { fieldParty, facing } from "../src/story/lineupBattle";
import { defaultLineup, toggleMember, validLineup } from "../src/story/party";
import { validateEncounter } from "../src/story/partyValidation";
import { advance, choose, continueStory, fitsStory, pendingBattle, startStory } from "../src/story/reader";
import { storySchema, type Story } from "../src/story/schema";
import { prepareStoryScreen } from "../src/story/storyBattle";
import { loadBattle } from "../src/translate/battleIndex";
import { prepareBattle } from "../src/translate/prepareBattle";

const story = stories[0];
const now = "2026-12-17T00:00:00.000Z";
function atCard(source = story) {
  const road = { ...startStory(source, now), line_index: 8 };
  return { ...choose(source, road, "hold", now), line_index: 6 };
}
const card = atCard();
const battle = pendingBattle(story, card)!;
const original = ["char_player", "char_aldric", "char_mira"];
const all = [...original, "char_tobin"];

function change(edit: (s: Story) => void, s = structuredClone(story)) {
  edit(s);
  return storySchema.parse(s);
}

test("the protagonist, characters and roster references are validated", () => {
  expect(() => change(s => delete s.party)).toThrow(/party/);
  expect(() => change(s => delete s.party![0].protagonist)).toThrow(/protagonist/);
  expect(() => change(s => s.party![1].protagonist = true)).toThrow(/protagonist/);
  expect(() => change(s => s.party!.push(s.party![1]))).toThrow(/Duplicate/);
  expect(() => change(s => s.party![1].unit = "unknown")).toThrow(/Unknown party unit/);
  expect(() => change(s => s.party![1].character = "unknown")).toThrow(/Unknown party character/);
});

test("reject duplicate, impossible or thirteenth recruits on a reachable branch", () => {
  expect(() => change(s => s.scenes[0].remember = [
    { type: "recruit", character: "char_tobin", unit: "unit_mage" },
  ])).toThrow(/already/);
  expect(() => change(s => s.scenes[0].remember = [
    { type: "recruit", character: "missing", unit: "unit_mage" },
  ])).toThrow(/Unknown character/);
  expect(() => change(s => {
    for (let i = 0; i < 9; i++) {
      s.characters.push({ id: String(i), name: String(i) });
      s.party!.push({ character: String(i), unit: "unit_knight" });
    }
  })).toThrow(/12 party/);
});

test("leave ignores absent members, releases required members and refuses the protagonist", () => {
  // Before 1.9 a member could leave even if a later battle had exits for their fall.
  const leave = (character: string) => change(s => {
    s.scenes[0].remember = [{ type: "leave", character }];
  }, passAtDusk18());
  expect(() => leave("char_player")).toThrow(/protagonist/);
  expect(atCard(leave("char_tobin")).party).toEqual(card.party);
  const party = atCard(leave("char_mira")).party;
  expect(defaultLineup(party, battle)).toEqual(["char_player", "char_aldric", "char_tobin"]);
  expect(validLineup(party, battle, ["char_player", "char_aldric"])).toBe(true);
});

test.each([
  { lineup: { max: 0 } }, { lineup: { max: 9 } }, { lineup: { max: 1.5 } },
  { lineup: { max: 2 } }, { guests: ["hero"] }, { guests: ["grunt_1"] },
  { guests: ["knight", "knight"] }, { required: ["missing"] }, { required: ["char_mira", "char_mira"] },
])("reject bad encounter %j", fields => {
  expect(() => change(s => Object.assign(s.scenes[1].next, fields))).toThrow();
});

test("zone capacity includes guests even if the current party would fit", () => {
  const result = loadBattle("protect-the-villager")!.result;
  if (!result.ok) throw Error();
  const errors: string[] = [];
  validateEncounter({ ...battle, guests: ["villager"] },
    { ...result.config, deployment: { columns: [2, 5], rows: [9, 9] } },
    new Set(original), message => errors.push(message));
  expect(errors).toEqual(["Zone too small for lineup and guests."]);
});

test("legacy 1.5 cast becomes a party in cast order with all members required", () => {
  const legacy = change(s => {
    s.schema_version = "1.5";
    delete s.party;
    s.scenes[1].remember = s.scenes[1].remember!.filter(e => e.type !== "recruit");
    const { required, lineup, ...rest } = battle;
    s.scenes = s.scenes.filter(s => !s.id.endsWith("_dead") && s.id !== "hold_victory_player");
    s.scenes[1].next = { ...rest, victory: [{ if_fallen: "char_aldric", goto: "hold_victory_aldric" },
      { if_fallen: "char_mira", goto: "hold_victory_mira" }, { goto: "hold_victory" }], cast: { hero: "char_player", knight: "char_aldric", archer: "char_mira" } };
  }, passAtDusk18());
  expect(legacy.party).toEqual(story.party);
  expect(legacy.scenes[1].next).toMatchObject({ required: original });
  expect(legacy.scenes[1].next).not.toHaveProperty("cast");
});

test("default order, locks, minimum and maximum", () => {
  const party = [card.party[3], ...story.party!];
  const { lineup, ...implicit } = battle;
  expect(defaultLineup(party, implicit)).toEqual(all);
  for (const id of original) expect(toggleMember(party, battle, all, id)).toBe(all);
  expect(toggleMember(party, battle, all, "char_tobin")).toEqual(original);
  const capped = { ...battle, lineup: { max: 3 } };
  expect(toggleMember(party, capped, original, "char_tobin")).toBe(original);
  expect(validLineup(party, capped, all)).toBe(false);
  expect(validLineup(party, battle, [])).toBe(false);
  expect(validLineup(party, { ...battle, required: [] }, ["char_player"])).toBe(true);
});

test("guest goals require a guest, who joins outside the cap with the original stats", () => {
  const escort = { ...battle, battle: "protect-the-villager", lineup: { max: 3 } };
  expect(() => change(s => s.scenes[1].next = escort)).toThrow(/goal names ally villager/);
  const instruction = { ...escort, guests: ["villager"] };
  const source = change(s => s.scenes[1].next = instruction);
  const screen = prepareStoryScreen(source, instruction);
  const state = fieldParty(source, instruction, screen.initialState!, card.party, original);
  expect(state.units.filter(u => u.faction === "ally").map(u => [u.id, u.name])).toEqual([
    ["hero", "You"], ["char_aldric", "Ser Aldric"], ["char_mira", "Mira"], ["villager", "Villager"],
  ]);
  const guest = prepareBattle("protect-the-villager")!.initialState!.units.find(u => u.id === "villager")!;
  expect(state.units[3].stats).toEqual(guest.stats);
  const html = renderToStaticMarkup(<Prepare screen={screen} save={card} story={source} battle={instruction} start={() => {}} />);
  expect(html).toContain("Joining you: Villager");
  expect(html.match(/role="checkbox"/g)).toHaveLength(4);
});

test("formation uses the chosen team's speed and returning or retrying spends nothing", () => {
  const before = structuredClone(card);
  const custom = { ...battle, required: [] };
  const base = prepareStoryScreen(story, custom).initialState!;
  expect(facing(base)).toBe("Bandit Raider x2, Bandit Cutthroat x1, Bandit Shieldman x1, Bandit Archer x1");
  const slow = fieldParty(story, custom, base, card.party, ["char_player", "char_aldric"]);
  expect(slow.firstMover).toBe("enemy");
  const fast = fieldParty(story, custom, base, card.party, ["char_player", "char_mira"]);
  expect(fast.firstMover).toBe("ally");
  expect(fieldParty(story, custom, base, card.party, all).units[3]).toMatchObject({ id: "char_tobin", name: "Tobin", rosterRef: "unit_class_mage" });
  const start = startBattle(slow, openFormation(slow))!;
  expect(retryBattle(start).formation?.board).toEqual(slow);
  expect(card).toEqual(before);
  expect(card.battles).toEqual([]);
});

test("ambush sends no enemies or hidden trigger ids to Prepare", () => {
  const instruction = { ...battle, battle: "bandit-ambush" };
  const screen = prepareStoryScreen(story, instruction);
  expect(screen.initialState!.units.every(u => u.faction === "ally")).toBe(true);
  expect(JSON.stringify(screen)).not.toMatch(/grunt_1|bandit_leader|unit_bandit/);
  const html = renderToStaticMarkup(<Prepare story={story} save={card} screen={screen} battle={instruction} start={() => {}} />);
  expect(html).toContain("You cannot see the enemy.");
  expect(html).not.toContain("Facing:");
});

for (const lineup of [original, all]) {
  test("all endings remain reachable with " + lineup.length + " selected", () => {
    const endings = new Set<string>();
    for (const id of ["fall_back", "runner"]) {
      endings.add(choose(story, { ...startStory(story, now), line_index: 8 }, id, now).scene_id);
    }
    for (const target of ["none", "char_aldric", "char_mira", "hero"]) {
      const result = continueStory(story, { ...card, mode: "easy" }, { outcome: target === "hero" ? "defeat" : "victory",
        turns: 8, unit_fates: { [target]: "down" } }, now, lineup);
      expect(result.party).toEqual(card.party);
      expect(result.battles[0].lineup).toEqual(lineup);
      expect(result.battles[0].down).toEqual(target === "none" ? [] : [target === "hero" ? "char_player" : target]);
      expect(fitsStory(story, result)).toBe(true);
      const end = advance(story, { ...result, line_index: story.scenes.find(s => s.id === result.scene_id)!.lines.length - 1 }, now);
      expect(end.finished).toBe(true);
      endings.add(end.scene_id);
    }
    for (const target of ["hero", ...lineup.slice(1)]) {
      const result = continueStory(story, card, { outcome: "victory", turns: 8,
        unit_fates: { [target]: target === "hero" ? "down" : "dead" } }, now, lineup);
      expect(fitsStory(story, result)).toBe(true);
      endings.add(result.scene_id);
    }
    const expected = new Set(story.scenes.filter(s => s.next.type === "end").map(s => s.id));
    if (!lineup.includes("char_tobin")) expected.delete("hold_victory_tobin_dead");
    expect(endings).toEqual(expected);
  });
}
