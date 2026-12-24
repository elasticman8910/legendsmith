export const growingStats = ["hp", "attack", "defense", "magic", "resistance", "speed"] as const;
export type Stat = typeof growingStats[number];
export type Focus = readonly Stat[];
export type PartyFocus = Record<string, Focus>;

export function validFocus(focus: Focus) {
  return (focus.length === 1 || focus.length === 2) && new Set(focus).size === focus.length
    && focus.every(stat => growingStats.includes(stat));
}

// One promoted stat step adds 20% of the original value, in sixtieths.
export const statStep = 12;

// Each level contributes whole sixtieths of the original class value.
export function growthStep(stat: Stat, focus: Focus = []) {
  if (!focus.includes(stat)) return 4;
  return focus.length === 1 ? 6 : 5;
}

export function exactStat(base: number, total: number) {
  return base * (60 + total) / 60;
}
