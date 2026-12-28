import { expect, test } from "vitest";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { candidates } from "../src/engine/core/scoredTurn";
import { previewSummon } from "../src/engine/core/summon";
import { syncHorses, dismount } from "../src/engine/core/riding";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, enemyFor, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const team = defaultTicks(base);

function setup(keys: string[], level = 20): BattleState {
  const chosen = keys.map(k => k.split(":")[0]);
  const enemy = enemyFor(base, level, { enemy: { chosen, promotions: keys } });
  const s = fieldLineup(base, 4, team, level, {}, team, {}, enemy);
  return { ...s, phase: "enemy", enemySeed: 22 };
}

function position(key: string) {
  const s = setup([key]);
  const [player, , , , actor] = s.units;
  Object.assign(actor, { column: 4, row: 4 });
  return { s: syncHorses(s), actor, player };
}
const get = (s: BattleState, u: BattleUnit) => s.units.find(t => t.id === u.id)!;
function results(s: BattleState, u: BattleUnit, skill?: string) {
  return Array.from(candidates(s, u)).filter(c => c.skill?.id === skill).map(c => c.result);
}

test("sword Spellstrike tries all four landings from the same aim", () => {
  const { s, actor, player } = position("unit_fighter:battlemage");
  actor.hasMoved = true;
  Object.assign(player, { column: 4, row: 6 });
  const stops = results(s, actor, "spellstrike").map(r => get(r,actor));
  expect(stops.map(u => [u.column,u.row]).sort()).toEqual([[3,6],[4,5],[4,7],[5,6]]);
});

test.each([true,false])("Charge and Ride Through have every direction, mounted %s", mounted => {
  const { s, actor } = position("unit_scout:outrider");
  const ready = mounted ? s : dismount({ ...s, selectedUnitId: actor.id });
  const rider = get(ready, actor);
  const neighbors = [[3,4],[4,3],[4,5],[5,4]];
  for (const [i,[column,row]] of neighbors.entries()) Object.assign(ready.units[i], { column,row });
  for (const skill of ["charge","ride_through"]) {
    const turns = results(ready,rider,skill).filter(r => !!get(r,actor).mounted === mounted);
    for (const u of ready.units.slice(0,4)) expect(turns.some(r => get(r,u).hp < u.hp)).toBe(true);
  }
});

test("dismount at any free point of a ride, mount again and keep the remaining movement", () => {
  const { s, actor } = position("unit_guard:outrider");
  const horse = s.units[5];
  const drops = results(s, actor).filter(r => {
    const end = get(r, actor);
    return end.row === 6 && end.column === 4 && !end.mounted;
  });
  expect([...new Set(drops.map(r => get(r, horse).row))].sort()).toEqual([4,5,6]);
  const foot = dismount({ ...s, selectedUnitId: actor.id });
  expect(results(foot,get(foot, actor)).some(r => get(r,actor).mounted && get(r,actor).row === 8)).toBe(true);
  expect(nextEnemyAction(drops[0])).toBe(drops[0]);
});

test("Dispel can cleanse an ally, strip the opponent or remove rubble on the ground", () => {
  const s = setup(["unit_class_mage:sage", "unit_monk"]);
  const [player, , , , actor, friend] = s.units;
  Object.assign(player, { column: actor.column, row: 2, sanctuary: 4 });
  actor.hasMoved = true;
  friend.chill = 2;
  s.rubble = [{ column: actor.column, row: 1, ownerId: player.id, stacks: 3 }];
  const casts = results(s,actor,"dispel");
  expect(casts.some(r => !get(r,friend).chill)).toBe(true);
  expect(casts.some(r => !get(r,player).sanctuary)).toBe(true);
  expect(casts.some(r => !r.rubble?.length)).toBe(true);
});

test.each([
  ["unit_acolyte:warden","lifelink"], ["unit_acolyte:chronomancer","haste"],
  ["unit_acolyte:chronomancer","time_slip"], ["unit_acolyte:paladin","aegis"],
])("%s tries %s on either teammate", (key, skill) => {
  const s = setup([key,"unit_fighter","unit_monk"]);
  const [left,actor,right] = s.units.slice(4);
  actor.hasMoved = true;
  Object.assign(left,{ cooldowns: { sweep: 1 } });
  Object.assign(right,{ cooldowns: { recovery: 0 } });
  const casts = results(s,actor,skill);
  for (const ally of [left,right]) {
    expect(casts.some(r => {
      const u = get(r,ally);
      return skill === "time_slip" ? !Object.keys(u.cooldowns).length : u[skill as "haste" | "lifelink" | "aegis"];
    })).toBe(true);
  }
});

test("Runeknight tries three shields and four end runes, with no rune swap after casting", () => {
  const { s, actor } = position("unit_guard:runeknight");
  actor.hasMoved = true;
  const shields = results(s,actor,"elemental_shield").map(r => get(r,actor));
  expect([...new Set(shields.map(u => u.elementalShield))].sort()).toEqual(["fire","ice","lightning"]);
  expect(shields.every(u => u.rune === u.elementalShield)).toBe(true);
  expect([...new Set(results(s,actor).map(r => get(r,actor).rune))].sort()).toEqual(["fire","ice","lightning","none"]);
});

test("Summon tries each element on each adjacent tile, or form and its exit", () => {
  const { s, actor } = position("unit_class_mage:summoner");
  actor.hasMoved = true;
  const bodies = results(s,actor,"summon").map(r => r.units.at(-1)!);
  expect(new Set(bodies.map(u => [u.creature!.element,u.column,u.row].join())).size).toBe(16);
  actor.hp = 5;
  const forms = results(s,actor,"summon");
  expect(forms.map(r => get(r,actor).form?.element).sort()).toEqual(["earth","fire","ice","lightning"]);
  const unit = get(forms[0],actor);
  Object.assign(unit,{ hasActed:false, hasAttacked:false });
  expect(results(forms[0],unit).some(r => r.log.some(e => e.type === "leave_form") && get(r, unit).hp === 0)).toBe(true);
});

test.each([true,false])("Lifeshare targets its own companion, downed %s", downed => {
  const { s, actor } = position("unit_scout:beastmaster");
  const wolf = s.units[5];
  Object.assign(wolf, { column:5,row:4,downed,hp:downed ? 0 : 1 });
  const result = results(s,actor,"lifeshare")[0];
  expect(get(result,wolf).hp).toBeGreaterThan(wolf.hp);
  expect(get(result,wolf).downed).toBe(false);
});

test("five hybrids with two summons and a beast finish the level 40 phase in 750 ms", () => {
  let s = setup(["unit_fighter:knight", "unit_guard:sentinel", "unit_scout:beastmaster",
    "unit_class_mage:summoner", "unit_acolyte:chronomancer"],40);
  const owner = s.units[7];
  Object.assign(owner,{ row: 2 });
  for (const element of ["fire","ice"] as const) {
    Object.assign(get(s,owner), { hp:owner.maxHp,hasAttacked:false,hasActed:false });
    s = previewSummon({ ...s,selectedUnitId:owner.id },element,{ column:owner.column,row:element==="fire"?1:3 })!.result;
  }
  Object.assign(get(s,owner), { hasActed:false,hasAttacked:false });
  const start = performance.now();
  const order: string[] = [];
  for (let i=0; i<8; i++) {
    const next = nextEnemyAction(s);
    order.push(next.units.find(u => u.hasActed && !get(s,u).hasActed)!.id);
    s = next;
  }
  const ms = performance.now() - start;
  expect(order).toEqual([4,5,6,9,7,10,11,8].map(i => s.units[i].id));
  expect(nextEnemyAction(s)).toBe(s);
  console.info("Hybrid enemy phase", ms.toFixed(1), "ms");
  expect(ms).toBeLessThan(750);
});

test("setup points cannot buy a redundant Haste or a cost-only Sacrifice", () => {
  const s = setup(["unit_acolyte:chronomancer", "unit_monk:warden"]);
  const [caster, warden] = s.units.slice(4);
  caster.hasMoved = warden.hasMoved = true;
  expect(results(s, warden, "sacrifice")).toHaveLength(0);
  warden.bleed = 1;
  expect(results(s, warden, "sacrifice")).toHaveLength(1);
  expect(results(s, caster, "haste")).toHaveLength(1);
  const baseSpeed = warden.exactSpeed;
  warden.haste = { base: baseSpeed, bonus: caster.exactSpeed };
  Object.assign(warden, { exactSpeed: baseSpeed + caster.exactSpeed });
  expect(results(s, caster, "haste")).toHaveLength(0);
});
