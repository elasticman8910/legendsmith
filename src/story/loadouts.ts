import { inventory, wearer, improve, wornAt, setSlot, pieceName, type Company, type Slot, type Wearer } from "./gear";
import { assign, remaining, type Loadout, type Slots } from "../engine/core/carriedItems";
import { itemsById, type Bag } from "../translate/itemRegistry";
import { weaponsById } from "../translate/weapons";
import type { Setup } from "../translate/storyField";
import type { SavedStory } from "./schema";

type Row = SavedStory["setups"][number];
export type Places = Row["loadouts"];
type Plan = Places[number]["gear"];
export type Gear = { weapon: string; items: Slots; gear?: Plan };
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
  const gear = held ? held.gear : list[index].gear;
  next[Math.min(index, list.length)] = { name, setup: { weapon, items }, ...(gear && {gear}) };
  return next;
}

export function deletePlace(list: Places, index: number) {
  return list.filter((_, i) => i !== index);
}

export function matches(held: Gear, saved: Setup, gear?: Plan) {
  if (gear && (held.gear?.element !== gear.element ||
      [...held.gear?.accessories ?? []].sort().join() !== [...gear.accessories].sort().join())) return false;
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

export function rememberGear(w: Wearer): NonNullable<Plan> {
  return { element: wornAt(w.worn,"armor")?.gear.armor?.element,
    accessories: [wornAt(w.worn,0)?.kind ?? null, wornAt(w.worn,1)?.kind ?? null] };
}

export function dress(save: Company, id: string, weapon?: string, gear?: Plan) {
  const w = wearer(save,id);
  const free = inventory(save).filter(p => p.free || p.holders.some(h => h.id === id));
  let worn = w.worn;
  const allowed = weapon && w.weapons.includes(weapon);
  if (allowed) worn = setSlot(worn,"weapon",free.find(p => p.weapon === weapon)?.key);
  if (gear) {
    worn = setSlot(worn,"armor",free.find(p => p.armor === w.ref && p.gear.armor?.element === gear.element)?.key);
    for (const i of [0,1] as const) {
      worn = setSlot(worn,i,free.find(p => p.fit === w.fit && p.kind === gear.accessories[i])?.key);
    }
  }
  return editSetup(save.setups,id,allowed ? {weapon} : {}).map(r => r.character === id ? {...r,worn} : r);
}

export function gaps(save: Company, id: string, gear: Plan, names: Kit["names"]) {
  const w = wearer(save,id);
  const missing: {slot: Slot; message: string}[] = [];
  if (!gear) return missing;
  for (const slot of ["armor",0,1] as const) {
    const need = slot === "armor" ? gear.element : gear.accessories[slot];
    if (!need || wornAt(w.worn,slot)) continue;
    const name = slot === "armor" ? pieceName(slot,w.ref,w.weapon,undefined,need) : pieceName(need,w.ref,w.weapon);
    const holders = inventory(save).filter(p => slot === "armor"
      ? p.armor === w.ref && p.gear.armor?.element === need : p.fit === w.fit && p.kind === need)
      .flatMap(p => p.holders.map(h => names[h.id]));
    const reason = holders.length ? holders.join(" and ") +
      (holders.length > 1 || holders[0] === "You" ? " are" : " is") + " wearing it" : "none left in the stash";
    missing.push({slot, message: name + ": " + reason + "."});
  }
  return missing;
}

export function fillGear(save: Company, id: string, missing: Slot[]) {
  const w = wearer(save,id);
  const worn = improve(w, inventory(save).filter(p => p.free), missing.filter(s => !wornAt(w.worn,s)));
  return save.setups.map(r => r.character === id ? {...r,worn} : r);
}
