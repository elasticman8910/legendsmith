import type { Bag } from "../../translate/itemRegistry";
import type { BattleState, BattleUnit } from "./battleState";

export type Slots = [string | null, string | null];
export type Loadout = Record<string, Slots>;

export function counts(ids: (string | null)[]): Bag {
  const result: Bag = [];
  for (const id of ids) {
    if (!id) continue;
    const stack = result.find(item => item.id === id);
    if (stack) stack.count++;
    else result.push({ id, count: 1 });
  }
  return result;
}

export function inventory(state: BattleState, unit: BattleUnit): Bag {
  if (unit.companion || unit.creature || unit.form || unit.faction !== "ally") return [];
  return state.bag.length || !unit.slots ? state.bag : counts(unit.slots);
}

export function remaining(stash: Bag, loadout: Loadout) {
  const assigned = Object.values(loadout).flat();
  return stash.map(({ id, count }) => ({ id, total: count, count: count - assigned.filter(i => i === id).length }));
}

export function assign(stash: Bag, loadout: Loadout, unit: string, index: number, item: string | null) {
  if (!loadout[unit] || (index !== 0 && index !== 1)) return loadout;
  if (item !== null && !remaining(stash, loadout).some(s => s.id === item && s.count > 0)) return loadout;
  const slots: Slots = [...loadout[unit]];
  slots[index] = item;
  return { ...loadout, [unit]: slots };
}

export function slotsFor(stash: Bag, chosen: string[], saved?: unknown): Loadout {
  const slots = saved && typeof saved === "object" && "slots" in saved ? saved.slots : undefined;
  let result: Loadout = {};
  for (const id of chosen) result[id] = [null, null];
  if (slots && typeof slots === "object" && !Array.isArray(slots)) {
    for (const id of chosen) {
      const pair = (slots as Record<string, unknown>)[id];
      if (!Array.isArray(pair)) continue;
      for (const index of [0, 1]) {
        if (typeof pair[index] === "string") result = assign(stash, result, id, index, pair[index]);
      }
    }
    return result;
  }
  // Give at most one Salts per member before cycling through the Tonics.
  for (const stack of stash) {
    let left = stack.count;
    const passes = stack.id === "smelling_salts" ? 1 : 2;
    for (let pass = 0; pass < passes && left; pass++) {
      for (const id of chosen) {
        const free = result[id].indexOf(null);
        if (free !== -1 && left) {
          result[id][free] = stack.id;
          left--;
        }
      }
    }
  }
  return result;
}

export function equipItems(units: BattleUnit[], stash: Bag, slots?: Loadout) {
  const ids = units.filter(u => u.faction === "ally" && !u.guest).map(u => u.rosterRef);
  const loadout = slotsFor(stash, ids, { slots });
  return units.map(u => u.faction === "ally" && !u.guest ? { ...u, slots: loadout[u.rosterRef] } : u);
}
