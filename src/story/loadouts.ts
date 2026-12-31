import { assign, remaining, type Loadout, type Slots } from "../engine/core/carriedItems";
import { itemsById, type Bag } from "../translate/itemRegistry";
import { weaponsById } from "../translate/weapons";
import type { Setup } from "../translate/storyField";
import type { SavedStory } from "./schema";

type Row = SavedStory["setups"][number];
export type Places = Row["loadouts"];
export type Gear = { weapon: string; items: Slots };
export type Kit = {
  id: string; role: string; weapon: string; weapons: string[];
  bag: Bag; slots: Loadout; names: Record<string, string>;
};

export function editPlace(list: Places, index: number, name: string, held?: Gear): Places {
  name = name.trim();
  if (!name || name.length > 20) throw Error("Use 1 to 20 characters.");
  if (index < 0 || index >= 3 || !Number.isInteger(index) || (!held && !list[index])) {
    throw Error("Choose one of the three places.");
  }
  if (list.some((entry, i) => i !== index && entry.name.toLowerCase() === name.toLowerCase())) {
    throw Error("Choose a different name.");
  }
  const { weapon, items } = held ?? list[index].setup;
  const next = [...list];
  next[Math.min(index, list.length)] = { name, setup: { weapon, items } };
  return next;
}

export function deletePlace(list: Places, index: number) {
  return list.filter((_, i) => i !== index);
}

export function matches(held: Gear, saved: Setup) {
  return held.weapon === saved.weapon && held.items.every((item, i) => item === (saved.items?.[i] ?? null));
}

export function putOn(kit: Kit, saved: Setup) {
  const { id, role, bag, weapons } = kit;
  const allowed = saved.weapon && weapons.includes(saved.weapon);
  const warning = saved.weapon && !allowed
    ? `${weaponsById.get(saved.weapon)?.name ?? saved.weapon}: a ${role} cannot use it.` : "";
  let slots: Loadout = { ...kit.slots, [id]: [null, null] };
  for (const [index, item] of (saved.items ?? []).entries()) {
    if (item) slots = assign(bag, slots, id, index, item);
  }
  return { weapon: allowed ? saved.weapon! : kit.weapon, slots, warning };
}

export function missingItems({ id, slots, names }: Kit, saved: Setup) {
  return (saved.items ?? []).flatMap((item, i) => {
    if (!item || slots[id][i]) return [];
    const holders = Object.keys(slots).filter(key => key !== id && slots[key].includes(item));
    const reason = holders.length ? "held by " + holders.map(key => names[key]).join(", ") : "none left in the stash";
    const prefix = i === 1 && saved.items?.[0] === item ? "Second " : "";
    return [prefix + itemsById.get(item)!.name + ": " + reason + "."];
  });
}

export function fillRest({ id, bag, slots }: Kit, saved: Setup) {
  for (const [index, item] of (saved.items ?? []).entries()) {
    if (!item || slots[id][index]) continue;
    const kind = itemsById.get(item)!.effect.type;
    if (kind !== "heal" && kind !== "revive") continue;
    let best: string | undefined;
    let strongest = 0;
    for (const stack of remaining(bag, slots)) {
      const effect = itemsById.get(stack.id)!.effect;
      if (stack.count <= 0 || effect.type !== kind) continue;
      const strength = "fraction" in effect ? effect.fraction : effect.amount;
      if (strength > strongest) {
        best = stack.id;
        strongest = strength;
      }
    }
    if (best) slots = assign(bag, slots, id, index, best);
  }
  return slots;
}

export function editSetup(rows: Row[], character: string, patch: Setup, places?: Places) {
  const old = rows.find(row => row.character === character);
  const replacement = { ...old, character, setup: { ...old?.setup, ...patch }, loadouts: places ?? old?.loadouts ?? [] };
  return old ? rows.map(row => row === old ? replacement : row) : [...rows, replacement];
}

// Record the entire visible deal together so saving one slot cannot clear the others.
export function saveSlots(rows: Row[], slots: Loadout) {
  for (const [id, items] of Object.entries(slots)) rows = editSetup(rows, id, { items });
  return rows;
}
