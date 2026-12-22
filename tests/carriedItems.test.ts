import { expect, test, vi } from "vitest";
import { assign, inventory, remaining, slotsFor } from "../src/engine/core/carriedItems";
import { endPhase, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { retryBattle, startBattle } from "../src/engine/core/formation";
import { itemOptions, previewItem, useItem } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { candidates, defaultTicks, enemyFor, fieldLineup, levelChoices } from "../src/translate/standaloneParty";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { battleIndexSchema, loadBattleIndex } from "../src/translate/battleIndex";
import { itemsSchema } from "../src/translate/itemRegistry";
import registry from "../data/items_registry.json";

const id = "the-proving-ground";
const base = prepareBattle(id)!.initialState!;
const stash = base.stash!;
const team = defaultTicks(base);
const salt = "smelling_salts", tonic = "healing_tonic";
const pair = [salt, tonic];
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

test.each([
  [1, [pair]],
  [2, [pair, pair]],
  [3, [pair, pair, [tonic, tonic]]],
  [4, [pair, pair, [tonic, null], [tonic, null]]],
] as const)("default deal for %i allies", (size, expected) => {
  const chosen = team.slice(0, size);
  expect(Object.values(slotsFor(stash, chosen))).toEqual(expected);
  const allies = fieldLineup(base, 4, chosen).units.filter(u => u.faction === "ally");
  expect(allies.map(u => u.slots)).toEqual(expected);
});

test("no excess assignments, removal returns stock and a new member is empty", () => {
  const slots = slotsFor(stash, team);
  expect(assign(stash, slots, team[2], 1, salt)).toBe(slots);
  expect(assign(stash, slots, team[2], 1, tonic)).toBe(slots);
  const fewer = slotsFor(stash, team.slice(1), { slots });
  expect(remaining(stash, fewer).map(s => s.count)).toEqual([1, 1]);
  const added = slotsFor(stash, team, { slots: fewer });
  expect(added[team[0]]).toEqual([null, null]);
  expect(assign(stash, added, team[1], 1, salt)[team[1]]).toEqual([salt, salt]);
});

test("own slots only, empty after use even next turn, restored on retry", () => {
  const s = structuredClone(base);
  const guard = unit(s, "guard");
  Object.assign(guard, { hp: 0, downed: true });
  expect(itemOptions(s, "scout", salt)).toEqual([]);
  expect(itemOptions(s, "guard", tonic)).toEqual([]);
  const next = useItem(selectUnit(s, "fighter"), salt, "guard");
  expect(unit(next, "fighter").slots).toEqual([null, tonic]);
  expect(unit(next, "guard").slots).toEqual(pair);
  expect(unit(next, "guard").hp).toBe(30);
  expect(unit(s, "fighter").slots).toEqual(pair);
  const later = endPhase(endPhase(next));
  expect(unit(later, "fighter").slots).toEqual([null, tonic]);
  expect(itemOptions(later, "guard", tonic).length).toBeGreaterThan(0);
  const retry = retryBattle(base);
  expect(unit(startBattle(base, retry.formation!)!, "fighter").slots).toEqual(pair);
});

test.each([[1, 27], [80, 85]])("silenced carrier heals a target with %i of 85 HP", (hp, expected) => {
  const s = selectUnit(structuredClone(base), "fighter");
  unit(s, "fighter").silencePhases = 1;
  Object.assign(unit(s, "guard"), { hp, maxHp: 85 });
  expect(previewItem(s, tonic, "guard")?.targetHpAfter).toBe(expected);
  const done = useItem(s, tonic, "guard");
  expect(unit(done, "guard").hp).toBe(expected);
  expect(unit(done, "fighter")).toMatchObject({ hasAttacked: true, slots: [salt, null] });
  expect(unit(done, "guard").slots).toEqual(pair);
});

test("duplicate tonics consume one slot per action including self-heals", () => {
  const s = selectUnit(structuredClone(base), "scout");
  Object.assign(unit(s, "scout"), { hp: 1, slots: [tonic, tonic] });
  const used = useItem(s, tonic, "scout");
  expect(unit(used, "scout")).toMatchObject({ hp: 16, slots: [null, tonic] });
  expect(useItem(used, tonic, "scout")).toBe(used);
});

test.each(levelChoices)("no enemy can carry at level %i", level => {
  for (const candidate of candidates) {
    const enemy = { ...enemyFor(base, level), chosen: [candidate] };
    const s = fieldLineup(base, 4, team, level, {}, [], {}, enemy);
    const opponent = s.units.find(u => u.faction === "enemy")!;
    expect(opponent.slots).toBeUndefined();
    expect(inventory(s, opponent)).toEqual([]);
  }
});

test("lineup persistence, legacy default, unknown and excess items dropped in party order", () => {
  let raw = "";
  vi.stubGlobal("local" + "Storage", { getItem: () => raw, setItem: (_: string, v: string) => { raw = v; } });
  try {
    const defaults = slotsFor(stash, team);
    saveStandaloneLineup(id, team);
    expect(slotsFor(stash, team, loadStandaloneLineup(id))).toEqual(defaults);
    const slots = assign(stash, defaults, team[0], 1, null);
    saveStandaloneLineup(id, team, 10, {}, [], {}, enemyFor(base, 10), slots);
    expect(slotsFor(stash, team, loadStandaloneLineup(id))).toEqual(slots);
    const bad = { ...slots, [team[2]]: ["missing", salt] };
    expect(slotsFor(stash, team, { slots: bad })).toEqual({ ...slots, [team[2]]: [null, null] });
  } finally { vi.unstubAllGlobals(); }
});

test("strict stash entries and fractional healing", () => {
  const entry = loadBattleIndex().find(b => b.id === id)!;
  for (const patch of [{ item_slots: 3 }, { stash: undefined }, { stash: [] }, { bag: [] },
    { schema_version: "1.0" }, { stash: [...stash, stash[0]] }, { stash: [{ id: "unknown", count: 1 }] }]) {
    expect(battleIndexSchema.safeParse([{ ...entry, ...patch }]).success).toBe(false);
  }
  for (const fraction of [0, 1.1, "0.3"]) {
    const item = { ...registry.items[0], effect: { type: "heal", fraction } };
    expect(itemsSchema.safeParse({ ...registry, items: [item] }).success).toBe(false);
  }
});

test("The Rearguard still uses a single shared bag", () => {
  const state = prepareBattle("the-rearguard")!.initialState!;
  expect(state.stash).toBeUndefined();
  for (const ally of state.units.filter(u => u.faction === "ally")) {
    expect(ally.slots).toBeUndefined();
    expect(inventory(state, ally)).toBe(state.bag);
  }
});
