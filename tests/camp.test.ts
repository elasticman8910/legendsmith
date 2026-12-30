import { expect, test } from "vitest";
import { campGroups, campParty } from "../components/camp/party";
import { storyRows } from "../components/useStoryParty";
import { stories } from "../src/story/catalog";
import { startStory } from "../src/story/reader";
import { checkStorySave } from "../src/story/storage";
import { handOut } from "../src/translate/storyField";
import { editPlace, deletePlace, matches, putOn, fillRest, missingItems, type Gear, type Kit } from "../src/story/loadouts";

const held: Gear = { weapon: "sword", items: ["bandage", "bandage"] };
const kit: Kit = {
  id: "you", role: "Knight", weapon: "axe", weapons: ["axe", "sword"], names: { you: "You", mage: "Tobin" },
  slots: { you: ["bandage", null], mage: [null, null] }, bag: [{ id: "bandage", count: 2 }],
};

test("three named places support saving, renaming, replacing and deleting", () => {
  const one = editPlace([], 0, "  Up close  ", held);
  expect(one).toEqual([{ name: "Up close", setup: held }]);
  for (const name of [" ", "x".repeat(21), "up CLOSE"]) expect(() => editPlace(one, 1, name, held)).toThrow();
  const two = editPlace(one, 1, "a", held);
  const three = editPlace(two, 2, "x".repeat(20), held);
  expect(() => editPlace(three, 3, "Extra", held)).toThrow();
  expect(() => editPlace(three, 1, "Up close")).toThrow();
  const renamed = editPlace(three, 0, "Spare");
  expect(renamed[0]).toEqual({ name: "Spare", setup: held });
  const replaced = editPlace(renamed, 0, "Spare", { weapon: "axe", items: [null, null] });
  expect(matches(held, replaced[0].setup)).toBe(false);
  expect(deletePlace(replaced, 0)).toEqual(three.slice(1));
  expect(matches(held, three[0].setup)).toBe(true);
});

test("both Bandages fit after returning the wearer's own copy", () => {
  expect(putOn(kit, held)).toEqual({ weapon: "sword", slots: { ...kit.slots, you: held.items }, warning: "" });
  expect(kit.slots.you).toEqual(["bandage", null]);
});

test("a held item stays with its owner and a blocked weapon stays off", () => {
  const slots = { ...kit.slots, mage: ["bandage", null] as Kit["slots"][string] };
  const result = putOn({ ...kit, slots }, { ...held, weapon: "bow" });
  expect(result).toMatchObject({ slots, weapon: "axe", warning: "Bow: a Knight cannot use it." });
  expect(missingItems({ ...kit, slots: result.slots }, held)).toEqual(["Second Bandage: held by Tobin."]);
});

test("missing items report empty stock, replacements keep filled slots and take the strongest free heal", () => {
  const wanted: Gear = { weapon: "axe", items: ["bandage", "healing_draught"] };
  const { slots } = putOn(kit, wanted);
  expect(missingItems({ ...kit, slots }, wanted)).toEqual(["Healing Draught: none left in the stash."]);
  const bag = [...kit.bag, { id: "healing_tonic", count: 1 }, { id: "smelling_salts", count: 1 }];
  expect(fillRest({ ...kit, bag, slots }, wanted).you).toEqual(["bandage", "healing_tonic"]);
  expect(fillRest({ ...kit, bag: bag.slice(-1), slots }, wanted)).toEqual(slots);
  const revival: Gear = { weapon: "axe", items: [null, "smelling_salts"] };
  expect(fillRest({ ...kit, slots }, revival)).toEqual(slots);
  expect(fillRest({ ...kit, slots, bag }, revival).you).toEqual(["bandage", "smelling_salts"]);
});

const story = stories.find(s => s.id === "the-pass-at-dusk")!;
const save = startStory(story, "2026-12-01T00:00:00Z");

test("Camp keeps everyone's dealt slots on first edit and Prepare reads the same equipment", () => {
  let current = save;
  const camp = () => campParty(story, current, 5, next => { current = next; });
  const { rows, slots } = camp();
  expect(current.setups).toEqual([]);
  rows[0].sheet.supplies.choose("char_player", 0, null);
  camp().rows[0].sheet.choice.equip!("bow");
  expect(current).toEqual({ ...save, setups: current.setups });
  expect(checkStorySave(story, current)).toEqual(current);
  const dealt = handOut(current.bag, current.party.map(m => ({
    id: m.character, setup: current.setups.find(row => row.character === m.character)?.setup,
  })));
  expect(dealt).toEqual({ ...slots, char_player: [null, slots.char_player[1]] });
  const prepare = storyRows(story, current, 5, current.setups, dealt, () => {});
  expect(prepare.rows[0].held.id).toBe("bow");
  expect(prepare.supplies.slots).toEqual(camp().slots);
});

test("an old loadout cannot replace deferred promotion, focus, steps or beast", () => {
  const setup = { promotion: "unit_fighter:ranger", focus: ["attack" as const], beast: "horse", steps: { "13": "saved" } };
  const old = { name: "Old", setup: { ...held, focus: ["speed" as const], promotion: null, beast: "wolf" } };
  let current: typeof save = { ...save, setups: [{ character: "char_player", setup, loadouts: [old] }] };
  const { rows } = campParty(story, current, 1, next => { current = next; });
  const { kit, equip, places } = rows[0].sheet.loadouts;
  expect(rows[0].sheet.choice.active).toBe(false);
  const result = putOn(kit, places[0].setup);
  equip(result.slots, result.weapon);
  expect(current.setups[0].setup).toMatchObject({ ...setup, weapon: "sword" });
  expect(editPlace(places, 0, "Renamed")[0].setup).toEqual(held);
  expect(checkStorySave(story, current)).toEqual(current);
});

test("last lineup skips absent members and has first claim on scarce items", () => {
  expect(campGroups(save)).toEqual([{ title: "Party", ids: save.party.map(m => m.character) }]);
  const later = { ...save, battles: [{ scene_id: "hold", lineup: ["gone", "char_mira", "char_player", "dead"],
    outcome: "victory" as const, turns: 5, down: [], dead: ["dead"] }],
    bag: [{ id: "bandage", count: 1 }], setups: save.party.map(m => ({
      character: m.character, setup: { items: held.items }, loadouts: [],
    })) };
  expect(campGroups(later)).toEqual([
    { title: "Last line-up", ids: ["char_mira", "char_player"] },
    { title: "Also in camp", ids: ["char_aldric"] },
  ]);
  for (const setups of [later.setups, []]) {
    const { slots } = campParty(story, { ...later, setups }, 5, () => {});
    expect(slots).toEqual({ char_mira: ["bandage", null], char_player: [null, null], char_aldric: [null, null] });
  }
});
