import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, enemyFor, fieldLineup } from "../src/translate/standaloneParty";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationLine } from "../src/engine/core/engagement";
import { role } from "../src/engine/core/enemyScore";

const base = prepareBattle("the-proving-ground")!.initialState!;
const party = defaultTicks(base);
function battle(level: number, solo = false) {
  const enemy = enemyFor(base, level);
  return fieldLineup(base, 4, party, level, {}, party, {}, solo ? { ...enemy, chosen: ["unit_guard"] } : enemy);
}
const guardian = (s: BattleState) => s.units.find(u => u.id === "enemy_guard")!;

test.each([10, 20, 40])("the level %i Guardian leads even with Fortify", level => {
  const s = battle(level);
  expect(role(guardian(s), s.units)).toBe("front");
  expect(formationLine(s).leaders).toContain(guardian(s));
});

test.each([1, 2, 22, 99])("a healthy lone Guardian never retreats without hitting (seed %i)", enemySeed => {
  let s: BattleState = { ...battle(20, true), enemySeed };
  for (let i = 0; i < 60 && !s.outcome; i++) {
    if (s.phase === "ally") s = endPhase(s);
    const unit = guardian(s);
    const { gap } = formationLine(s);
    const result = nextEnemyAction(s);
    const hit = s.units.some(u => u.faction === "ally" && result.units.find(v => v.id === u.id)!.hp < u.hp);
    if (!hit && 2 * unit.hp >= unit.maxHp) expect(gap(guardian(result))).toBeLessThanOrEqual(gap(unit));
    s = endPhase(result);
  }
}, 30000);

test.each([10, 18, 19, 20, 40])("mobile attacks do not turn melee roles into ranged roles at level %i", level => {
  const side = battle(level).units.filter(u => u.faction === "enemy");
  expect(Object.fromEntries(side.map(u => [u.id, role(u, side)]))).toEqual({
    enemy_fighter: "front", enemy_guard: "front", enemy_scout: "striker",
    enemy_mage: "ranged", enemy_monk: "front",
  });
  const config = { ...enemyFor(base, level), chosen: ["unit_acolyte"] };
  const priest = fieldLineup(base, 4, party, level, {}, party, {}, config).units.find(u => u.faction === "enemy")!;
  expect(role(priest, [priest])).toBe("support");
});
