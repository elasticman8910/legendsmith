import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { ReachButton, showReach } from "../components/Reach";
import { selectUnit } from "../src/engine/core/battleState";
import { enemyReach } from "../src/engine/core/enemyReach";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { loadReach, saveReach } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";

const tile = (column: number, row: number) => ({ column, row });
function setup(move = 1, range = 1) {
  const state = prepareBattle("the-proving-ground")!.initialState!;
  const enemy = state.units.find(u => u.id === "enemy_fighter")!;
  const guard = state.units.find(u => u.id === "guard")!;
  Object.assign(enemy, tile(4, 4), { skills: [], hasMoved: true, hasActed: true });
  enemy.stats = { ...enemy.stats, move, range };
  state.units = [guard, enemy];
  return { state, enemy, guard };
}

test.each([[1, 13], [3, 41]])("one step and range %i cover the full diamond", (range, count) => {
  const { state } = setup(1, range);
  const copy = structuredClone(state);
  const tiles = enemyReach(state);
  expect(tiles).toHaveLength(count);
  for (let row = 0; row < 10; row++) for (let column = 0; column < 10; column++) {
    expect(tiles.some(t => t.column === column && t.row === row))
      .toBe(Math.abs(column - 4) + Math.abs(row - 4) <= range + 1);
  }
  expect(state).toEqual(copy);
});

test("a blocking ally moving and undoing changes the reachable tiles", () => {
  const { state, guard } = setup(2);
  Object.assign(guard, tile(4, 5));
  const before = enemyReach(state);
  expect(before).not.toContainEqual(tile(4, 7));
  const moved = moveUnit(selectUnit(state, guard.id), 5, 5);
  expect(enemyReach(moved)).toContainEqual(tile(4, 7));
  expect(enemyReach(undoMove(moved))).toEqual(before);
});

test("coverage includes damage from reachable centres, only when ready next phase", () => {
  const { state, enemy } = setup();
  enemy.skills = [skillsById.get("firestorm")!];
  enemy.cooldowns.firestorm = 1;
  expect(enemyReach(state)).not.toContainEqual(tile(9, 6));
  enemy.cooldowns.firestorm = 0;
  expect(enemyReach(state)).toContainEqual(tile(9, 6));
  expect(enemyReach(state)).not.toContainEqual(tile(9, 7));
  enemy.skills = [skillsById.get("aimed_shot")!];
  expect(enemyReach(state)).toContainEqual(tile(9, 5));
  expect(enemyReach(state)).not.toContainEqual(tile(9, 6));
  enemy.skills = [skillsById.get("sweep")!];
  expect(enemyReach(state)).toContainEqual(tile(6, 5));
});

test("two overlapping enemies contribute once per tile, including hidden enemies", () => {
  const { state, enemy } = setup();
  state.units.push({ ...enemy, id: "other", column: 6, stealth: { hidden: true, bonus: .5 } });
  const tiles = enemyReach(state);
  expect(tiles).toContainEqual(tile(2, 4));
  expect(tiles).toContainEqual(tile(8, 4));
  expect(tiles.filter(t => t.column === 5 && t.row === 4)).toHaveLength(1);
  expect(new Set(tiles.map(t => t.row * 10 + t.column)).size).toBe(tiles.length);
});

test("downed, defeated and fled enemies contribute nothing", () => {
  const { state, enemy } = setup();
  for (const status of [{ downed: true }, { defeated: true }, { fled: true }]) {
    expect(enemyReach({ ...state, units: [{ ...enemy, ...status }] })).toEqual([]);
  }
});

afterEach(() => vi.unstubAllGlobals());
test("Reach toggles, persists across loads and defaults on for invalid or unavailable storage", () => {
  const key = "legendsmith:reach";
  const data = new Map<string, string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (k: string) => data.get(k),
    setItem: (k: string, v: string) => data.set(k, v),
  });
  expect(loadReach()).toBe(true);
  for (const enabled of [false, true]) {
    saveReach(enabled);
    expect(data.get(key)).toBe(enabled ? "on" : "off");
    expect(loadReach()).toBe(enabled);
    expect(renderToStaticMarkup(<ReachButton enabled={loadReach()} toggle={() => {}} />))
      .toContain('aria-pressed="' + enabled + '"');
  }
  data.set(key, "false");
  expect(loadReach()).toBe(true);
  vi.stubGlobal("local" + "Storage", undefined);
  expect(() => saveReach(false)).not.toThrow();
  expect(loadReach()).toBe(true);
});

test("aiming and the enemy phase temporarily hide Reach", () => {
  const { state } = setup();
  expect(showReach(false, state, false)).toBe(false);
  expect(showReach(true, state, true)).toBe(false);
  expect(showReach(true, { ...state, phase: "enemy" }, false)).toBe(false);
  expect(showReach(true, state, false)).toBe(true);
});
