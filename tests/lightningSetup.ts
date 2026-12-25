import type { BattleState } from "../src/engine/core/battleState";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
export const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
export const at = (column: number, row = 5) => ({ column, row });
export const skill = (id: string) => skillsById.get(id)!;

export function setup(hybrid = "battlemage", level = 20) {
  const s = fieldLineup(base, 4, defaultTicks(base), level,
    { unit_class_mage: ["magic", hybrid === "summoner" ? "hp" : "attack"] },
    ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage:" + hybrid]);
  s.phase = "ally";
  s.selectedUnitId = "mage";
  s.units.forEach((u, i) => Object.assign(u, at(i, 9)));
  const user = get(s, "mage"), foe = get(s, "enemy_fighter"), ally = get(s, "guard");
  Object.assign(user, at(4));
  Object.assign(foe, at(5));
  return { s, user, foe, ally };
}
