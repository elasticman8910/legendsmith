import { expect, test } from "vitest";
import { actionTap, type ActionFocus } from "../components/actionTap";
import { isDoubleTap, DOUBLE_TAP_MS } from "../components/gridTap";
import { prepareBattle } from "../src/translate/prepareBattle";
import { castText, skillText } from "../src/translate/battleWords";
import { selectUnit, type Tile } from "../src/engine/core/battleState";

const area: ActionFocus = { kind: "area", actionId: "flame_cross", centre: null, id: null };
const clear = { column: 6, row: 6 };
const own = { column: 5, row: 9 };
function setup(id: string) {
  return selectUnit(prepareBattle("the-burning-ford")!.initialState!, id);
}

function tap(state: ReturnType<typeof setup>, focus: ActionFocus, tile: Tile) {
  const next = actionTap(state, focus, tile);
  expect(isDoubleTap(next.previousTap, { ...tile, time: 10 }, DOUBLE_TAP_MS)).toBe(false);
  return next;
}

test.each(["skill", "item"] as const)("%s previews, re-aims and executes on a double tap after preview", kind => {
  const s = setup(kind === "skill" ? "archer" : "knight");
  s.units[0].hp = s.units[1].hp = 5;
  const actionId = kind === "skill" ? "aimed_shot" : "healing_draught";
  const first = tap(s, { kind, actionId, id: null }, s.units[0]);
  expect(first.state).toBe(s);
  expect(first.focus?.id).toBe("hero");
  const changed = tap(s, first.focus!, s.units[1]);
  expect(changed.state).toBe(s);
  expect(changed.focus?.id).toBe("knight");
  const single = actionTap(s, changed.focus!, { ...s.units[1], time: 500 });
  expect(single.state).toBe(s);
  const done = actionTap(s, single.focus!, { ...s.units[1], time: 600 }, single.previousTap);
  expect(done.previousTap).toBeNull();
  expect(done.focus).toBeNull();
  expect(done.state.log).toMatchObject([{ targetId: "knight" }]);
});

test("a single repeat never casts and a fresh double tap confirms the preview", () => {
  const s = setup("mage");
  const first = tap(s, area, own);
  const blocked = tap(s, first.focus!, own);
  expect(blocked.state).toBe(s);
  expect(blocked.focus).toEqual(first.focus);
  const changed = tap(s, blocked.focus!, clear);
  expect(changed.state).toBe(s);
  expect(changed.focus).toMatchObject({ centre: clear });
  expect(tap(s, changed.focus!, clear).state).toBe(s);
  Object.assign(s.units[4], clear);
  const single = actionTap(s, changed.focus!, { ...clear, time: 500 });
  expect(actionTap(s, single.focus!, { ...clear, time: 600 }, single.previousTap).state.log).toMatchObject([{ type: "cast", hits: [{ targetId: "grunt_1" }] }]);
  const safe = { ...s, rules: { ...s.rules, friendly_fire: false } };
  expect(tap(safe, first.focus!, own).state).toBe(safe);
});

test("tapping a new area centre never casts, even on a different tile in the same cross", () => {
  const s = setup("mage");
  const first = tap(s, area, clear);
  const changed = tap(s, first.focus!, { column: 6, row: 7 });
  expect(changed.state).toBe(s);
  expect(changed.focus).toMatchObject({ centre: { column: 6, row: 7 } });
});

test("player and roster self-use and cast grammar", () => {
  expect(skillText("Hero", "Healing Draught", "Hero", true)).toBe("Hero uses Healing Draught on itself");
  expect(skillText("Hero", "Second Wind", "Hero", true)).toBe("Hero uses Second Wind on itself");
  expect(skillText("You", "Bandage", "You", true)).toBe("You use Bandage on yourself");
  expect(castText("You", "Flame Cross", 3)).toBe("You cast Flame Cross: 3 hit");
  expect(castText("Mage", "Flame Cross", 0)).toContain("Hits no one");
});
