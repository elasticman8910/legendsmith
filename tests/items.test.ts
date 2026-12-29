import { expect, test } from "vitest";
import { itemsSchema, itemsById, bagSchema } from "../src/translate/itemRegistry";
import registry from "../data/items_registry.json";
import index from "../data/battles/index.json";
import { battleIndexSchema } from "../src/translate/battleIndex";
import { prepareBattle } from "../src/translate/prepareBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { latestEvent } from "../components/latestEvent";
import { selectUnit, deselect, waitUnit, endPhase } from "../src/engine/core/battleState";
import { itemStatus, itemOptions, previewItem, useItem, useSkill } from "../src/engine/core/skills";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnit, undoMove } from "../src/engine/core/movement";

const potion = "healing_draught";
const salts = "smelling_salts";
function setup() {
  const state = prepareBattle("the-rearguard")!.initialState!;
  return selectUnit(state, "hero");
}

test("the registry allows only support effects and unique items", () => {
  const item = registry.items[0];
  expect(itemsSchema.parse(registry)).toEqual(registry);
  for (const items of [[item, item], [{ ...item, effect: { type: "damage", amount: 1 } }],
    [{ ...item, effect: { type: "revive", fraction: 1.1 } }], [{ ...item, cooldown: 1 }]]) {
    expect(itemsSchema.safeParse({ ...registry, items }).success).toBe(false);
  }
});

test.each([0, -1, 100, 1.5, "2"])("rejects invalid starting count %s", count => {
  expect(battleIndexSchema.safeParse([{ ...index[0], bag: [{ id: potion, count }] }]).success).toBe(false);
});

test("one stack per known id, inclusive limits and standalone defaults", () => {
  const stack = { id: potion, count: 99 };
  expect(bagSchema.parse([stack, { id: salts, count: 1 }])).toHaveLength(2);
  expect(bagSchema.safeParse([stack, stack]).success).toBe(false);
  expect(bagSchema.safeParse([{ ...stack, id: "unknown" }]).success).toBe(false);
  for (const battle of index.slice(0, 4)) expect(prepareBattle(battle.id)!.initialState!.bag).toEqual([]);
  expect(setup().bag).toEqual([{ id: potion, count: 2 }, { id: salts, count: 1 }]);
});

test("shared heals cap at maximum, spend only on use and disappear at zero", () => {
  const state = setup();
  state.units[0].hp = 29;
  state.units[1].hp = 12;
  const before = structuredClone(state);
  const first = useItem(state, potion, "hero");
  expect(previewItem(state, potion, "hero")?.result).toEqual(first);
  expect(first.units[0]).toMatchObject({ hp: 30, cooldowns: {}, hasAttacked: true });
  expect(first.bag[0].count).toBe(1);
  const second = useItem(selectUnit(waitUnit(first), "archer"), potion, "knight");
  expect(second.units[1].hp).toBe(19);
  expect(second.bag).toEqual([{ id: salts, count: 1 }]);
  const next = endPhase(endPhase(second));
  expect(itemOptions(next, "hero", potion)).toEqual([]);
  expect(summarizeBattle({ ...second, outcome: "victory" })).toMatchObject({ ok: true, summary: {
    schema_version: "1.2", items_used: [{ id: potion, count: 2 }], items_left: second.bag,
  } });
  expect(state).toEqual(before);
});

test("items share attack and skill commitment, including undo of a later move", () => {
  const state = setup();
  state.units[0].hp = 1;
  const spent = useItem(state, potion, "hero");
  expect(deselect(spent)).toBe(spent);
  expect(selectUnit(spent, "knight")).toBe(spent);
  expect(attackUnit(spent, "knight")).toBe(spent);
  expect(useSkill(spent, "second_wind", "hero")).toBe(spent);
  expect(useItem(spent, potion, "hero")).toBe(spent);
  const undo = undoMove(moveUnit(spent, 3, 8));
  expect(undo).toEqual(spent);
  for (const other of [attackUnit(state, "knight"), useSkill(state, "second_wind", "hero")]) {
    expect(useItem(other, potion, "hero")).toBe(other);
  }
  const strict = useItem({ ...state, rules: { ...state.rules, action_order: "move_then_attack" } }, potion, "hero");
  expect(strict.units[0].hasActed).toBe(true);
  expect(undoMove(strict)).toBe(strict);
  const loose = useItem({ ...state, rules: { ...state.rules, unit_commitment: false } }, potion, "hero");
  expect(deselect(loose).selectedUnitId).toBeNull();
});

test("moving into item range keeps the user selected and spending finishes the turn", () => {
  const state = selectUnit(deselect(setup()), "archer");
  state.units[1].hp = 10;
  const moved = moveUnit(state, 4, 8);
  expect(moved.selectedUnitId).toBe("archer");
  const used = useItem(moved, potion, "knight");
  expect(used.selectedUnitId).toBeNull();
  expect(used.units[2].hasActed).toBe(true);
  expect(undoMove(used)).toBe(used);
});

test("salts preserve the down count and cooldown, restoring a half-health ally's full turn", () => {
  const s = setup();
  Object.assign(s.units[1], { downed: true, downCount: 1, hp: 0, hasActed: true, hasMoved: true,
    hasAttacked: true, cooldowns: { shield_bash: 0 } });
  expect(useItem(s, potion, "knight")).toBe(s);
  const next = useItem(s, salts, "knight");
  expect(next.units[1]).toMatchObject({ hp: 18, downed: false, downCount: 1, hasMoved: false,
    hasActed: false, hasAttacked: false, cooldowns: { shield_bash: 0 } });
  expect(selectUnit(waitUnit(next), "knight").selectedUnitId).toBe("knight");
  expect(next.bag).toEqual([{ id: potion, count: 2 }]);
});

test("disabled reasons and restrictions include distance, phase and faction", () => {
  const s = setup();
  const status = (id: string) => itemStatus(s, s.units[0], itemsById.get(id)!);
  expect(status(salts)).toBe("No one is down");
  expect(status(potion)).toBe("Already at full HP");
  s.units[2].hp = 1;
  expect(status(potion)).toBe("No target in range");
  expect(useItem(s, potion, "archer")).toBe(s);
  s.units[3].hp = 1;
  expect(itemOptions(s, "grunt_1", potion)).toEqual([]);
  s.units[0].hp = 1;
  expect(itemOptions(endPhase(s), "hero", potion)).toEqual([]);
  s.units[0].hasAttacked = true;
  expect(status(potion)).toBe("Already acted");
});

test("item events address You as user, recipient and self", () => {
  const s = setup();
  s.units[0].name = "You";
  s.units[1].name = "Mira";
  s.units[0].hp = s.units[1].hp = 5;
  s.bag.push({ id: "bandage", count: 1 });
  const self = useItem(s, "bandage", "hero");
  expect(self.units[0].hp).toBe(10);
  expect(latestEvent(self)).toBe("You use Bandage on yourself · 10 HP");
  expect(latestEvent(useItem(s, potion, "knight"))).toBe("You use Healing Draught on Mira · 12 HP");
  const mira = selectUnit(deselect(s), "knight");
  expect(latestEvent(useItem(mira, "bandage", "hero"))).toBe("Mira uses Bandage on you · 10 HP");
});

test("even spending supplies without fighting loses The Rearguard", () => {
  let s = deselect(setup());
  while (!s.outcome && s.turn < 30) {
    for (const user of s.units.slice(0, 3)) {
      for (const stack of s.bag) {
        const option = itemOptions(s, user.id, stack.id)[0];
        if (option) s = waitUnit(useItem(selectUnit(s, user.id), stack.id, option.hit.id));
      }
    }
    s = endPhase(s);
    while (!s.outcome && s.phase === "enemy") {
      const next = nextEnemyAction(s);
      s = next === s ? endPhase(s) : next;
    }
  }
  expect(s.bag).toEqual([]);
  expect(s.outcome).toBe("defeat");
});
