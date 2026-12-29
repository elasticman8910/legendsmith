import { test, expect } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { openFormation, startBattle } from "../src/engine/core/formation";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { attackUnit } from "../src/engine/core/combat";
import { moveUnit } from "../src/engine/core/movement";
import { previewArea } from "../src/engine/core/area";
import { useSkill } from "../src/engine/core/skills";

const base = prepareBattle("slay-the-brute")!.initialState!;

function enemyPhase(state: BattleState) {
  if (state.phase === "ally") state = endPhase(state);
  for (let i = 0; i < state.units.length; i++) {
    const next = nextEnemyAction(state);
    if (next === state) break;
    state = next;
  }
  return endPhase(state);
}

test.each([1, 2, 3, 22])("idle party loses to the Brute, seed %i", enemySeed => {
  let state: BattleState = { ...base, enemySeed };
  let first = 0, formed = false, quiet = 0;
  for (let turn = 1; turn <= 60 && !state.outcome; turn++) {
    const before = state;
    state = enemyPhase(state);
    const hit = before.units.some((u,i) => u.faction === "ally" && u.hp > state.units[i].hp);
    if (hit && !first) first = turn;
    formed ||= !!state.formedUp;
    quiet = hit || !formed ? 0 : quiet + 1;
    expect(quiet).toBeLessThan(3);
  }
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThanOrEqual(5);
  expect(state.turn).toBeLessThanOrEqual(60);
  expect(state.outcome).toBe("defeat");
});

type Play = [string, number, number, string | [number, number]];
const turns: Play[][] = [
  [["mage",6,6,"wait"], ["fighter",3,5,"wait"], ["guard",4,6,"wait"], ["scout",5,4,"hide"]],
  [["mage",6,3,[4,1]], ["fighter",2,4,"bandit_1"], ["guard",4,4,"bandit_1"], ["scout",5,0,"bandit_3"]],
  [["mage",4,2,"brute"], ["fighter",3,3,"bandit_2"], ["guard",4,1,"brute"], ["scout",3,0,"brute"]],
  [["mage",4,2,[3,3]], ["guard",2,2,"bandit_1"], ["scout",3,0,"brute"]],
  [["mage",4,2,"brute"], ["guard",3,2,"wait"], ["scout",5,1,"brute"]],
  [["guard",5,3,"brute"], ["scout",6,2,"brute"]],
  [["guard",5,1,"brute"], ["scout",6,0,"brute"]],
  [["guard",6,1,"brute"]],
];

test("the default four on pure paths drive off bandits and defeat the Brute", () => {
  const party = defaultTicks(base);
  const initial = fieldLineup(base, 4, party, 10, {}, party);
  let state = startBattle({ ...initial, enemySeed: 6 }, openFormation(initial))!;
  for (const [index, actions] of turns.entries()) {
    if (index) state = enemyPhase(state);
    for (const [id, column, row, action] of actions) {
      const ready = moveUnit(selectUnit(state, id), column, row);
      expect(ready.units.find(u => u.id === id)).toMatchObject({ column, row });
      const next = Array.isArray(action)
        ? previewArea(ready, id, "flame_cross", { column: action[0], row: action[1] })!.result
        : action === "hide" ? useSkill(ready, "stealth", id)
        : action === "wait" ? ready : attackUnit(ready, action);
      if (action !== "wait") expect(next).not.toBe(ready);
      state = waitUnit(next);
    }
  }
  expect(state.log.some(e => e.type === "fled" && e.unitId.startsWith("bandit_"))).toBe(true);
  expect(state).toMatchObject({ outcome: "victory", turn: 8 });
});
