import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnit } from "../src/engine/core/movement";
import { useSkill } from "../src/engine/core/skills";
import { attackUnit } from "../src/engine/core/combat";

const initial = prepareBattle("the-night-riders")!.initialState!;

function enemyPhase(state: BattleState) {
  expect(state.phase).toBe("enemy");
  for (let i = 0; i <= state.units.length * 2; i++) {
    if (state.outcome) return state;
    const next = nextEnemyAction(state);
    if (state === next) return endPhase(state);
    state = next;
  }
  throw Error("Enemy phase did not finish");
}

test("Night Riders opens with a full enemy phase and idle play loses on turn 9", () => {
  let state = startBattle(initial, openFormation(initial))!;
  expect(state).toMatchObject({ phase: "enemy", firstMover: "enemy", turn: 1, log: [] });
  expect(selectUnit(state, "archer")).toBe(state);
  state = enemyPhase(state);
  expect(state).toMatchObject({ phase: "ally", turn: 1 });
  state = endPhase(state);
  expect(state).toMatchObject({ phase: "enemy", turn: 2 });
  while (!state.outcome && state.turn <= 9) state = endPhase(enemyPhase(state));
  expect(state).toMatchObject({ turn: 9, outcome: "defeat" });
  expect(summarizeBattle(state)).toMatchObject({ ok: true, summary: { turns: 9, outcome: "defeat" } });
});

test("screen the Archer behind the Hero, then win on turn 6 with all allies standing", () => {
  let formation = openFormation(initial);
  for (const [column, to, row] of [[3,3,8], [4,4,8], [5,3,9]]) {
    formation = formationTap(formationTap(formation, { column, row: 9 }), { column: to, row });
  }
  let state = enemyPhase(startBattle(initial, formation)!);
  function strike(id: string, target: string, tile?: [number, number], aimed = false) {
    state = selectUnit(state, id);
    expect(state.selectedUnitId).toBe(id);
    if (tile) {
      const moved = moveUnit(state, ...tile);
      expect(moved).not.toBe(state);
      state = moved;
    }
    const after = aimed ? useSkill(state, "aimed_shot", target) : attackUnit(state, target);
    expect(after).not.toBe(state);
    state = waitUnit(after);
  }
  function next() { state = enemyPhase(endPhase(state)); }
  strike("archer", "scout_1", [1,9], true);
  strike("hero", "scout_1", [3,5]);
  strike("knight", "scout_4", [4,5]);
  next();
  strike("archer", "scout_4", [2,9]);
  strike("hero", "scout_4");
  strike("knight", "scout_3", [4,4]);
  next();
  strike("archer", "scout_3");
  strike("hero", "scout_3", [2,7]);
  next();
  strike("archer", "scout_2", [6,9], true);
  strike("hero", "scout_2");
  strike("knight", "shooter_1", [3,4]);
  next();
  next();
  strike("hero", "shooter_1", [2,5]);
  strike("knight", "shooter_1");
  expect(state).toMatchObject({ outcome: "victory", turn: 6 });
  expect(state.units.filter(u => u.faction === "ally").every(u => u.hp > 0)).toBe(true);
});
