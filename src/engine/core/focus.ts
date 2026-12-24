export const growingStats = ["hp", "attack", "defense", "magic", "resistance", "speed"] as const;
export type Stat = typeof growingStats[number];
export type Focus = readonly Stat[];
export type PartyFocus = Record<string, Focus>;

export function validFocus(focus: Focus) {
  return (focus.length === 1 || focus.length === 2) && new Set(focus).size === focus.length
    && focus.every(stat => growingStats.includes(stat));
}

// One promoted stat step adds 20% of the original value, in sixtieths.
export function stepUnits(base: Record<Stat, number>, stat: Stat, choices: readonly Stat[]) {
  const units = base[stat] * 12;
  const other = choices.find(option => option !== stat);
  if (!other) return units;
  // Compare in sixtieths of a point. Five HP buy one point.
  const floor = base[other] * 6 * (stat === "hp" ? 5 : 1) / (other === "hp" ? 5 : 1);
  return Math.max(units, Math.ceil(floor));
}

// Each level contributes whole sixtieths of the original class value.
export function growthStep(stat: Stat, focus: Focus = []) {
  if (!focus.includes(stat)) return 4;
  return focus.length === 1 ? 6 : 5;
}

export function exactStat(base: number, total: number, extra = 0) {
  return (base * (60 + total) + extra) / 60;
}
