import { prepareBattle } from "../src/translate/prepareBattle";
import { resolveBattle } from "../src/engine/core/resolution";
import { readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { battleIndexSchema, loadBattleIndex, loadBattle as currentBattle } from "../src/translate/battleIndex";
import { loadBattle } from "./fixtures/legacy";
import { loadRegistries } from "../src/translate/registries";
import { createBattleState, endPhase } from "../src/engine/core/battleState";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { nextEnemyAction } from "../src/engine/core/enemy";

const index = loadBattleIndex();

function setup(id: string) {
  const battle = loadBattle(id);
  if (!battle) throw new Error(`Missing battle ${id}`);
  const { result } = battle;
  if (!result.ok) throw new Error(result.errors.join(", "));
  expect(result.warnings).toEqual([]);
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  expect(Object.keys(placement.positions).sort()).toEqual(result.config.units.map(unit => unit.id).sort());
  return createBattleState(result.config, placement.positions, loadRegistries().roster);
}

test("unique index entries cover every battle file in picker order", () => {
  const files = readdirSync("data/battles").filter(file => file !== "index.json");
  expect(index.map(entry => entry.file).sort()).toEqual(files.sort());
  expect(new Set(index.map(entry => entry.id)).size).toBe(index.length);
  expect(index.map(entry => entry.title)).toEqual([
    "Bandit Ambush", "Hold the Pass", "Protect the Villager", "Slay the Brute", "The Rearguard", "The Burning Ford", "The Ember Circle", "The Night Riders", "The Proving Ground",
  ]);
  expect(battleIndexSchema.safeParse([...index, { ...index[0], file: "extra.json" }]).success).toBe(false);
  expect(loadBattle("unknown")).toBeNull();
});

test.each(index)("$title validates and places its entire roster", ({ id }) => {
  const state = setup(id);
  const tiles = state.units.map(unit => `${unit.column},${unit.row}`);
  expect(new Set(tiles).size).toBe(state.units.length);
});

test("duplicate names are numbered independently in configuration order", () => {
  expect(setup("hold-the-pass").units.map(unit => [unit.id, unit.name])).toEqual([
    ["hero", "Hero"], ["knight", "Knight"], ["archer", "Archer"],
    ["grunt_1", "Bandit 1"], ["grunt_2", "Bandit 2"], ["grunt_3", "Bandit 3"],
    ["grunt_4", "Bandit 4"], ["shooter_1", "Bandit Archer 1"], ["shooter_2", "Bandit Archer 2"],
  ]);
});

function idlePass() {
  let state = setup("hold-the-pass");
  for (let turn = 1; turn <= 8 && !state.outcome; turn++) {
    state = endPhase(state);
    for (let i = 0; i < state.units.length; i++) {
      const next = nextEnemyAction(state);
      if (next === state) break;
      state = next;
    }
    state = endPhase(state);
  }
  return state;
}

test("Hold the Pass ends deterministically by the end of turn eight", () => {
  const result = idlePass();
  expect(["victory", "defeat"]).toContain(result.outcome);
  expect(result.turn).toBeLessThanOrEqual(8);
  expect(idlePass()).toEqual(result);
});

test("Hold the Pass ends in defeat without player actions", () => {
  expect(idlePass().outcome).toBe("defeat");
});

test.each(index.filter(entry => !entry.retired))("$title never asks a unit to flee", ({ id }) => {
  const result = currentBattle(id)!.result;
  if (!result.ok) throw Error(result.errors.join(", "));
  expect(result.config.exit_triggers.some(exit => exit.action === "flee_battle")).toBe(false);
});

test.each(["bandit_1", "bandit_2", "bandit_3", "bandit_4", "bandit_5", "bandit_6"])(
  "Slay the Brute keeps %s fighting at one HP", id => {
    const state = prepareBattle("slay-the-brute", "standalone", 6)!.initialState!;
    state.units.find(u => u.id === id)!.hp = 1;
    const result = resolveBattle(state);
    expect(result.log).toEqual([]);
    expect(result.units.find(u => u.id === id)).toMatchObject({ fled: false, defeated: false });
  });

test("Bandit Ambush requires defeating the leader even below a fifth of his HP", () => {
  const state = prepareBattle("bandit-ambush")!.initialState!;
  const leader = state.units.find(u => u.id === "bandit_leader")!;
  leader.hp = 1;
  expect(resolveBattle(state).outcome).toBeNull();
  Object.assign(leader, { hp: 0, downed: true, downCount: 2 });
  expect(resolveBattle(state).outcome).toBe("victory");
});
