import type { BattleUnit } from "./battleState";

export const chillNames = ["", "Chilled", "Frostbound", "Frozen"];

type Disable = "movement" | "action" | "neither";

// Only effects with a disposition participate. Stances and channels have their own lifetimes.
export const statusEffects = [
  { field: "weakened", disable: "neither", disposition: "harmful", name: "Weakened" },
  { field: "bleed", disable: "neither", disposition: "harmful", name: "Bleed" },
  { field: "dazzled", disable: "neither", disposition: "harmful", name: "Dazzled" },
  { field: "blinded", disable: "action", disposition: "harmful", name: "Blinded" },
  { field: "silencePhases", disable: "action", disposition: "harmful", name: "Silence" },
  { field: "pierced", disable: "neither", disposition: "harmful", name: (u: BattleUnit) => "Pierced " + u.pierced!.cut * 100 + "%" },
  { field: "sunderedUntil", disable: "neither", disposition: "harmful", name: "Sunder" },
  { field: "challenged", disable: "neither", disposition: "harmful", name: "Challenged" },
  { field: "hexedUntil", disable: "neither", disposition: "harmful", name: "Hexed" },
  { field: "pinned", disable: "movement", disposition: "harmful", name: "Pinned" },
  { field: "chill", disable: "movement", disposition: "harmful", name: (u: BattleUnit) => chillNames[u.chill!] },
  { field: "lifelink", disable: "neither", disposition: "helpful", name: "Lifelink" },
  { field: "haste", disable: "neither", disposition: "helpful", name: "Haste" },
  { field: "fortifyBonus", disable: "neither", disposition: "helpful", name: "Fortify" },
  { field: "sanctuary", disable: "neither", disposition: "helpful", name: "Sanctuary" },
  { field: "aegis", disable: "neither", disposition: "helpful", name: "Aegis" },
  { field: "elementalShield", disable: "neither", disposition: "helpful", name: "Elemental Shield" },
  { field: "imbue", disable: "neither", disposition: "helpful", name: "Imbued weapon" },
  { field: "iced", disable: "neither", disposition: "helpful", name: "Iced weapon" },
  { field: "stealth", disable: "neither", disposition: "helpful", name: "Stealth" },
] as const satisfies readonly {
  disable: Disable; field: keyof BattleUnit; disposition: "harmful" | "helpful"; name: string | ((u: BattleUnit) => string);
}[];

export function blocksStatus(unit: BattleUnit, effect: typeof statusEffects[number]["field"] | { disable: Disable }) {
  const kind = typeof effect === "string" ? statusEffects.find(s => s.field === effect)!.disable : effect.disable;
  if (effect === "pinned" && unit.skills.some(s => s.effect.type === "thick_skull")) return true;
  return (kind === "movement" && unit.rune === "ice") || (kind === "action" && unit.rune === "lightning");
}
