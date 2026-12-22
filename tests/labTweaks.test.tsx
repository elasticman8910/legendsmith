import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import StandalonePrepare from "../components/StandalonePrepare";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { useItem } from "../src/engine/core/skills";
import { tokenOpacity } from "../src/engine/scene/token";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const id = "the-proving-ground";
const battle = () => prepareBattle(id)!.initialState!;
const unit = (state: BattleState, id: string) => state.units.find(u => u.id === id)!;
const opacity = (state: BattleState, id: string) => tokenOpacity(state, unit(state, id), false);
const sweep = (s: BattleState) => castArea(selectUnit(s, "fighter"), "fighter", "sweep", { column: 3, row: 8 });

test("The Proving Ground uses Downed and shows both salts on Prepare", () => {
  const screen = prepareBattle(id)!;
  expect(screen.initialState?.rules.defeat_rule).toBe("downed");
  expect(screen.initialState?.stash).toEqual([{ id: "smelling_salts", count: 2 }, { id: "healing_tonic", count: 4 }]);
  expect(renderToStaticMarkup(<StandalonePrepare id={id} max={4} screen={screen} />)).toContain("Smelling Salts 0 of 2 left");
});

test.each([1, 40])("Smelling Salts restores half of level %i HP without restoring a stance", level => {
  const base = battle();
  for (const status of [
    { recovery: .2 }, { stealth: { hidden: true, bonus: .5 } },
    { shield: { fraction: .5, priorFacing: "up" } },
  ]) {
    const s = endPhase(fieldLineup(base, 4, defaultTicks(base), level));
    Object.assign(unit(s, "fighter"), status, { hp: 1 });
    Object.assign(unit(s, "enemy_mage"), { column: 3, row: 6 });
    const fallen = castArea(s, "enemy_mage", "flame_cross", { column: 3, row: 9 });
    expect(unit(fallen, "fighter").downed).toBe(true);
    const revived = useItem(selectUnit(endPhase(fallen), "guard"), "smelling_salts", "fighter");
    expect(unit(revived, "guard").slots).toEqual([null, "healing_tonic"]);
    expect(unit(revived, "fighter").slots).toEqual(["smelling_salts", "healing_tonic"]);
    const maxHp = level === 1 ? 60 : 216;
    expect(unit(revived, "fighter")).toMatchObject({ hp: maxHp / 2, maxHp, downCount: 2, downed: false });
    for (const state of [fallen, revived]) {
      const { recovery, stealth, shield } = unit(state, "fighter");
      expect([recovery, stealth, shield]).toEqual([undefined, undefined, undefined]);
    }
  }
});

test("Sweep spends the action and is ready on the next turn", () => {
  const first = sweep(battle());
  expect(unit(first, "fighter").cooldowns.sweep).toBe(0);
  const second = sweep(endPhase(endPhase(first)));
  expect(second.log.filter(e => e.type === "cast").map(e => e.turn)).toEqual([1, 2]);
});

test("a committed move dims only other unfinished standing allies until Undo, Wait or phase end", () => {
  const s = selectUnit(battle(), "guard");
  expect(opacity(s, "fighter")).toBe(1);
  const moved = moveUnit(s, 4, 8);
  expect(opacity(moved, "fighter")).toBe(.45);
  expect(opacity(moved, "guard")).toBe(1);
  expect(opacity(moved, "enemy_fighter")).toBe(1);
  const fighter = unit(moved, "fighter");
  expect(tokenOpacity(moved, { ...fighter, hasActed: true }, false)).toBe(1);
  expect(tokenOpacity(moved, { ...fighter, downed: true }, false)).toBe(1);
  expect(tokenOpacity(moved, fighter, true)).toBe(1);
  for (const after of [undoMove(moved), waitUnit(moved), endPhase(moved)]) expect(opacity(after, "fighter")).toBe(1);
});

test("an action with movement left dims allies only when switching units is locked", () => {
  const s = battle();
  const cast = sweep(s);
  expect(opacity(cast, "guard")).toBe(.45);
  expect(opacity(moveUnit(cast, 3, 8), "guard")).toBe(1);
  const free = sweep({ ...s, rules: { ...s.rules, unit_commitment: false } });
  expect(opacity(free, "guard")).toBe(1);
});
