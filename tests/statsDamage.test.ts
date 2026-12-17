import { expect, test } from "vitest";
import ambush from "../data/battles/test_skirmish.json";
import { createBattleState, endPhase, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { hitResult, previewAttack, skillImpact } from "../src/engine/core/combat";
import { castArea, previewArea } from "../src/engine/core/area";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { prepareBattle } from "../src/translate/prepareBattle";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries, statsSchema } from "../src/translate/registries";
import { skillsById, skillsSchema } from "../src/translate/skillRegistry";

const setup = (id = "the-ember-circle") => prepareBattle(id)!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
function damage(id: string) {
  const effect = skillsById.get(id)!.effect;
  if (effect.type !== "damage") throw Error(id);
  return effect;
}

test("magic and resistance allow zero, speed starts at one and all must be integers", () => {
  const stats = { ...unit(setup(), "hero").stats, magic: 0, resistance: 0, speed: 1 };
  expect(statsSchema.parse(stats)).toEqual(stats);
  for (const key of ["magic", "resistance", "speed"]) {
    for (const value of [-1, 0.5, undefined, ...(key === "speed" ? [0] : [])]) {
      expect(statsSchema.safeParse({ ...stats, [key]: value }).success).toBe(false);
    }
    const units = ambush.units.map(u => ({ ...u, stat_mods: { [key]: 0 } }));
    expect(validateBattleConfig({ ...ambush, units }).ok).toBe(false);
  }
});

test("stat multipliers respect the new minima and faster enemies still act second", () => {
  const units = ambush.units.map(u => ({ ...u,
    stat_mods: { magic: 1.5, resistance: 0.1, speed: u.faction === "ally" ? 0.01 : 10 },
  }));
  const result = validateBattleConfig({ ...ambush, units });
  if (!result.ok) throw Error(result.errors.join());
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const state = createBattleState(result.config, placement.positions, loadRegistries().roster);
  expect(unit(state, "hero").stats).toMatchObject({ magic: 3, resistance: 0, speed: 1 });
  expect(unit(state, "grunt_1").stats).toMatchObject({ magic: 0, speed: 40 });
  expect(state).toMatchObject({ turn: 1, phase: "ally" });
  expect(endPhase(state)).toMatchObject({ turn: 1, phase: "enemy" });
});

test("damage forms are mutually exclusive and magic needs nonnegative integer power", () => {
  const accepts = (fields: object) => skillsSchema.safeParse({
    schema_version: "1.3", skills: [{ ...skillsById.get("shield_bash"), effect: { type: "damage", ...fields } }],
  }).success;
  for (const fields of [{ amount: 5 }, { bonus: -3 }, { magic: true, power: 0 }]) expect(accepts(fields)).toBe(true);
  for (const fields of [{}, { magic: true }, { power: 1 }, { magic: false, power: 2 },
    { magic: true, power: -1 }, { magic: true, power: 1.5 }, { bonus: 1, amount: 1 },
    { magic: true, power: 0, amount: 1 }, { magic: true, power: 0, bonus: 1 }]) expect(accepts(fields)).toBe(false);
});

test("physical attacks use defense and the quarter floor", () => {
  const state = setup();
  const hero = unit(state, "hero"), bandit = unit(state, "grunt_1");
  expect(hitResult(hero, bandit).damage).toBe(6);
  expect(hitResult(bandit, hero).damage).toBe(2);
  expect(hitResult(bandit, unit(state, "knight")).damage).toBe(2);
  for (const [defense, expected] of [[7, 2], [6, 2], [5, 3]]) {
    expect(hitResult(hero, { ...bandit, stats: { ...bandit.stats, defense } }).damage).toBe(expected);
  }
});

test("magic uses power and the actual target's resistance", () => {
  const state = setup();
  const mage = unit(state, "mage"), bandit = unit(state, "grunt_1");
  const foe = unit(setup("the-burning-ford"), "bandit_mage");
  const cross = damage("flame_cross"), storm = damage("firestorm");
  expect(skillImpact(mage, bandit, cross).damage).toBe(7);
  expect(skillImpact(mage, bandit, storm).damage).toBe(9);
  expect(skillImpact(foe, unit(state, "knight"), cross).damage).toBe(6);
  expect(skillImpact(foe, mage, cross).damage).toBe(3);
  expect(skillImpact(unit(state, "bandit_sorcerer"), unit(state, "hero"), storm).damage).toBe(7);
  expect(skillImpact(bandit, mage, cross).damage).toBe(1);
});

test("channel vulnerability follows the rounded floor, negative bonus or flat amount", () => {
  const state = setup(), id = "bandit_sorcerer";
  const target = unit(beginChannel(endPhase(state), id, "firestorm", { kind: "unit", unitId: id }), id);
  const archer = unit(state, "archer"), shot = damage("silencing_shot");
  expect(skillImpact(archer, unit(state, id), shot).damage).toBe(2);
  expect(skillImpact(archer, target, shot).damage).toBe(3);
  const armored = { ...target, stats: { ...target.stats, defense: 100, resistance: 100 } };
  expect(skillImpact(archer, armored, damage("aimed_shot")).damage).toBe(5);
  expect(skillImpact(archer, armored, damage("firestorm")).damage).toBe(2);
  const strong = { ...archer, stats: { ...archer.stats, attack: 100, magic: 100 } };
  expect(skillImpact(strong, { ...armored, channel: undefined }, damage("shield_bash")).damage).toBe(5);
  expect(skillImpact(strong, armored, damage("shield_bash")).damage).toBe(8);
});

test("a single cross previews and applies each unit's own resistance", () => {
  const state = selectUnit(setup(), "mage"), centre = { column: 5, row: 9 };
  const preview = previewArea(state, "mage", "flame_cross", centre)!;
  expect(preview.hits.map(h => [h.hit.id, h.damage])).toEqual([["knight", 6], ["archer", 5], ["mage", 3]]);
  const after = castArea(state, "mage", "flame_cross", centre);
  for (const h of preview.hits) expect(unit(after, h.hit.id).hp).toBe(h.targetHpAfter);
});

test("enemy attack choice, preview and resolution agree at the floor", () => {
  const state = endPhase(setup());
  state.units = ["hero", "knight", "grunt_1"].map((id, i) =>
    ({ ...unit(state, id), column: i === 1 ? 5 : 4, row: i === 0 ? 5 : 4 }));
  const preview = previewAttack(state, "grunt_1", "hero")!;
  expect(preview.damage).toBe(2);
  const after = nextEnemyAction(state);
  expect(after.log[0]).toMatchObject({ targetId: "hero", damage: preview.damage });
  expect(unit(after, "hero").hp).toBe(preview.targetHpAfter);
});

test.each([
  ["the-burning-ford", "bandit_mage", "cast"],
  ["the-ember-circle", "bandit_sorcerer", "channel_began"],
])("%s caster picks a repeatable spell against clustered allies", (battle, caster, type) => {
  const state = endPhase(setup(battle));
  state.units = [...state.units.filter(u => u.faction === "ally"), { ...unit(state, caster), column: 5, row: 6 }];
  const before = structuredClone(state);
  const after = nextEnemyAction(state);
  expect(after.log[0]).toMatchObject({ type, casterId: caster });
  expect(after).toEqual(nextEnemyAction(before));
  expect(state).toEqual(before);
});
