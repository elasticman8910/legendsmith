import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup, enemyTraining } from "../src/translate/standaloneParty";
import { selectUnit, waitUnit, endPhase } from "../src/engine/core/battleState";
import { openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { attackUnit } from "../src/engine/core/combat";
import { previewArea } from "../src/engine/core/area";
import { nextEnemyAction } from "../src/engine/core/enemy";

type Play = [string, number, number, string | [string, number, number]];
type Win = { id: string; enemySeed: number; turn: number; turns: Play[][] };

// Slay the Brute's original recorded win remains in slayTheBrute.test.ts.
const wins: Win[] = [
  { id: "bandit-ambush", enemySeed: 1, turn: 3, turns: [
    [["fighter",3,6,["volley",3,2]],["mage",6,7,["flame_cross",6,3]],["scout",5,7,"bandit_shieldman"]],
    [["mage",3,7,"bandit_leader"],["scout",4,8,"bandit_leader"],["guard",4,7,"bandit_cutthroat_2"]],
    [["mage",2,9,["flame_cross",2,6]],["scout",4,9,"bandit_leader"]],
  ] },
  { id: "hold-the-pass", enemySeed: 10, turn: 8, turns: [
    [["fighter",3,6,["volley",3,2]],["mage",6,7,["flame_cross",6,3]]],
    [["scout",4,8,"bandit_raider_2"],["fighter",3,9,"bandit_raider_1"],["mage",6,8,"bandit_raider_2"]],
    [["mage",6,9,"bandit_raider_2"],["scout",5,9,"bandit_raider_1"],["fighter",3,9,"bandit_raider_1"],["guard",5,8,"bandit_raider_1"]],
    [["fighter",6,9,"bandit_cutthroat"],["scout",5,9,"bandit_cutthroat"],["guard",5,8,"bandit_cutthroat"]],
    [["scout",5,9,"bandit_cutthroat"],["guard",5,6,"bandit_shieldman"]],
    [["guard",5,9,"bandit_cutthroat"]],
    [["guard",3,8,"bandit_archer"]],
    [["guard",2,7,"bandit_archer"]],
  ] },
  { id: "protect-the-villager", enemySeed: 7, turn: 7, turns: [
    [],
    [["mage",5,7,["flame_cross",5,3]],["fighter",3,7,["volley",3,3]]],
    [["scout",4,9,"bandit_raider_2"],["fighter",3,8,"bandit_raider_1"],["mage",5,8,"bandit_raider_1"],["guard",3,7,"bandit_cutthroat"],["villager",6,8,"bandit_raider_2"]],
    [["scout",4,9,"bandit_raider_1"],["mage",5,9,["flame_cross",2,9]],["fighter",3,9,"bandit_brute"],["guard",3,7,"bandit_brute"]],
    [["scout",4,8,"bandit_raider_2"],["fighter",4,9,"bandit_cutthroat"],["villager",5,9,"bandit_cutthroat"],["guard",3,9,"bandit_brute"]],
    [["fighter",4,9,"bandit_brute"],["scout",2,9,"bandit_brute"],["guard",3,9,"bandit_brute"],["villager",4,8,"bandit_brute"]],
    [["fighter",4,9,"bandit_brute"],["scout",2,9,"bandit_brute"]],
  ] },
  { id: "the-ember-circle", enemySeed: 2, turn: 12, turns: [
    [],
    [["mage",5,7,["flame_cross",5,3]]],
    [["scout",7,7,"bandit_raider_1"],["mage",6,9,"bandit_raider_1"],["fighter",5,7,"bandit_cutthroat"],["guard",4,7,"bandit_shieldman"]],
    [["scout",7,8,"bandit_captain"],["fighter",5,8,"bandit_captain"]],
    [["scout",7,8,"bandit_captain"]],
    [["fighter",5,4,"bandit_shieldman"]],
    [],
    [["scout",4,6,"ember_sorcerer"]],
    [["scout",2,6,"ember_sorcerer"]],
    [["scout",4,7,"bandit_shieldman"]],
    [["scout",4,7,"bandit_shieldman"]],
    [["scout",1,5,"ember_sorcerer"]],
  ] },
];

function start(id: string, enemySeed: number, bows = false) {
  const { initialState, deployment } = prepareBattle(id, "standalone")!;
  const base = initialState!;
  const party = defaultTicks(base);
  const level = base.fixedLevel!;
  const { focus, promotions } = enemyTraining(level, party);
  const weapons: Record<string, string> = bows && level < 10 ? { unit_fighter: "bow", unit_scout: "bow" } : {};
  const team = fieldLineup(base, 4, party, level, focus, promotions, weapons);
  return startBattle({ ...team, enemySeed }, openFormation(team, deployment), deployment)!;
}

test.each(wins)("size 4 victory in $id on turn $turn", ({ id, enemySeed, turn, turns }) => {
  let state = start(id, enemySeed, true);
  let phase = 0;
  while (!state.outcome && state.turn <= turn) {
    if (state.phase === "enemy") {
      for (let i = 0; i < state.units.length; i++) {
        const next = nextEnemyAction(state);
        if (next === state) break;
        state = next;
      }
    } else {
      for (const [actor, column, row, action] of turns[phase++]) {
        const ready = moveUnit(selectUnit(state, actor), column, row);
        expect(ready.units.find(u => u.id === actor)).toMatchObject({ column, row });
        const next = typeof action === "string" ? attackUnit(ready, action) :
          previewArea(ready, actor, action[0], { column: action[1], row: action[2] })!.result;
        expect(next).not.toBe(ready);
        state = waitUnit(next);
      }
    }
    state = endPhase(state);
  }
  expect(phase).toBe(turns.length);
  expect(state).toMatchObject({ outcome: "victory", turn });
});

for (const id of [...wins.map(w => w.id), "slay-the-brute"]) {
  test.each([1, 2, 3, 22])(id + " idle default party, seed %i", seed => {
    let state = start(id, seed);
    for (let i = 0; i < 500 && !state.outcome; i++) {
      const next = nextEnemyAction(state);
      state = next === state ? endPhase(state) : next;
    }
    if (id === "hold-the-pass") expect(["defeat", "victory"]).toContain(state.outcome);
    else expect(state.outcome).toBe("defeat");
  });
}
