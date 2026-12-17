import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { castArea } from "../src/engine/core/area";
import { useSkill } from "../src/engine/core/skills";
import { attackUnit } from "../src/engine/core/combat";
import { moveUnit } from "../src/engine/core/movement";

function nextTurn(state: BattleState) {
  let result = endPhase(state);
  for (let i = 0; i <= state.units.length * 2; i++) {
    const next = nextEnemyAction(result);
    if (next === result) return endPhase(result);
    result = next;
  }
  throw new Error("Enemy phase did not finish");
}

test("bunching up lets the Bandit Mage strike two allies on turn two", () => {
  const initial = prepareBattle("the-burning-ford")!.initialState!;
  const first = nextTurn(initial);
  const before = structuredClone(first);
  const result = nextTurn(first);
  expect(result).toEqual(nextTurn(first));
  expect(first).toEqual(before);
  expect(result.log.find(e => e.type === "cast")).toMatchObject({
    casterId: "bandit_mage", centre: { column: 6, row: 9 },
    hits: [{ targetId: "archer", damage: 5 }, { targetId: "mage", damage: 3 }],
  });
  let idle = result;
  while (!idle.outcome && idle.turn <= 20) idle = nextTurn(idle);
  expect(idle.outcome).toBe("defeat");
});

test("Flame Cross catches four raiders at the ford and a tactical run wins", () => {
  let s = nextTurn(prepareBattle("the-burning-ford")!.initialState!);
  function act(id: string, tile?: [number, number], target?: string, skill?: string) {
    s = selectUnit(s, id);
    if (tile) {
      const moved = moveUnit(s, ...tile);
      expect(moved).not.toBe(s);
      s = moved;
    }
    if (target) {
      const hit = skill ? useSkill(s, skill, target) : attackUnit(s, target);
      expect(hit).not.toBe(s);
      s = hit;
    }
    s = waitUnit(s);
  }
  const moved = moveUnit(selectUnit(s, "mage"), 6, 6);
  s = castArea(moved, "mage", "flame_cross", { column: 6, row: 3 });
  expect(s.log.at(-1)).toMatchObject({ type: "cast", hits: [
    { targetId: "grunt_3" }, { targetId: "grunt_4" }, { targetId: "bandit_mage" }, { targetId: "shooter" },
  ] });
  act("archer", [7, 7], "bandit_mage", "aimed_shot");
  act("hero", [4, 6]);
  act("knight", [5, 7]);
  s = nextTurn(s);
  act("hero", undefined, "grunt_4");
  act("knight", [6, 7], "mage", "field_dressing");
  act("mage", [6, 9]);
  act("archer", undefined, "grunt_3");
  s = nextTurn(s);
  act("hero", [5, 8], "grunt_1");
  act("knight", undefined, "grunt_1");
  act("archer", undefined, "bandit_mage");
  s = nextTurn(s);
  act("archer", [9, 5], "shooter", "aimed_shot");
  act("hero", [7, 7], "grunt_2");
  act("knight", [7, 5], "grunt_2");
  s = nextTurn(s);
  act("knight", [8, 5], "archer", "field_dressing");
  act("archer", [9, 4], "shooter");
  expect(s).toMatchObject({ outcome: "victory", turn: 6 });
});
