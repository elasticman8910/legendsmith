import names from "../../data/unit_names.json";
import type { BattleUnit } from "../engine/core/battleState";
import type { ScaledBattle } from "./fixedBattle";
import { promotionsFor } from "./promotions";
import { loadRegistries } from "./registries";

import { beasts } from "./beastChoice";

const origins = new Map(loadRegistries().roster.units.map(u => [u.id, u.name]));

// Keep the label separate from the engine's tactical role.
type Identity = { displayRole?: string; face?: number };
export function identity(unit: BattleUnit): Identity {
  return unit as BattleUnit & Identity;
}

export function unitClass(unit: BattleUnit) {
  if (unit.wild) return beasts.find(b => b.id === unit.rosterRef)!.name;
  return (unit.promotedLetters && promotionsFor(unit.rosterRef).find(p => p.letters === unit.promotedLetters)?.name)
    || origins.get(unit.rosterRef) || unit.name;
}

export function face(seed: string) {
  let n = 0;
  for (const c of seed) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
  return n;
}

export function nameUnits(units: BattleUnit[], { seed, characters = [], cast }: Pick<ScaledBattle, "seed" | "characters" | "cast">,
  roleOf = (u: BattleUnit) => u.name.replace(/^Enemy /, "").replace(/ \d+$/, "")) {
  const reserved = ["You", ...characters.map(c => c.name), ...units.filter(u => u.faction === "ally" || u.wild).map(u => u.name)];
  const used = new Set(reserved.map(n => n.toLowerCase()));
  return units.map(u => {
    if (u.wild) return u;
    const row = cast?.find(c => c.id === u.id);
    const number = face(row ? JSON.stringify([seed, row.index, row.repeat]) : JSON.stringify([seed, u.id]));
    const named = { ...u, face: number };
    if (u.faction !== "enemy" || u.companion) return named;
    if (row?.entry.character) return { ...named,
      name: characters.find(c => c.id === u.id)?.name ?? u.name, displayRole: row.entry.role };
    if (names.every(n => used.has(n.toLowerCase()))) throw Error("No unused unit names remain.");
    let i = number % names.length;
    while (used.has(names[i].toLowerCase())) i = (i + 1) % names.length;
    const name = names[i];
    used.add(name.toLowerCase());
    const role = row ? row.entry.role ?? unitClass(u) : roleOf(u);
    return { ...named, name, displayRole: role };
  });
}
