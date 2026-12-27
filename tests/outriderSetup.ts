import { prepareBattle } from "../src/translate/prepareBattle";
import { fieldLineup, defaultTicks } from "../src/translate/standaloneParty";
import { syncHorses } from "../src/engine/core/riding";
import { at, get } from "./lightningSetup";

export const base = prepareBattle("the-proving-ground")!.initialState!;

export function riding(weapon = "daggers", id = "scout", both = false, level = 20) {
  const ref = "unit_" + id;
  const s = fieldLineup(base, 4, defaultTicks(base), level, {
    unit_guard: ["defense", "speed"], unit_scout: ["speed", "defense"],
  }, both ? ["unit_guard:outrider", "unit_scout:outrider"] : [ref + ":outrider"], { [ref]: weapon });
  s.phase = "ally";
  s.selectedUnitId = id;
  s.units.forEach((u,i) => Object.assign(u, at(i % 10, 9)));
  const user = get(s, id), foe = get(s, "enemy_fighter");
  Object.assign(user, at(4));
  Object.assign(foe, at(5));
  const state = syncHorses(s);
  return { state, user, foe, horse: get(state, id + "_horse") };
}
