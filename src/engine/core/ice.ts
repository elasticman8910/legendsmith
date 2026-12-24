import type { BattleState, BattleUnit, Tile } from "./battleState";

export const chillNames = ["", "Chilled", "Frostbound", "Frozen"];

export function moveLeft(unit: BattleUnit, stacks = unit.chill ?? 0) {
  if (unit.pinned) return 0;
  const move = unit.stats.move;
  const limit = stacks >= 2 ? 0 : stacks ? Math.max(1, Math.floor(move / 2)) : move;
  return Math.max(0, limit - (unit.iceMove ?? 0));
}

export function canUseAction(unit: BattleUnit) {
  return unit.chill !== 3 && unit.iceMove === undefined;
}

export function atIllusion(owner: BattleUnit, tile: Tile) {
  return owner.illusion?.column === tile.column && owner.illusion.row === tile.row;
}

export function breakIllusions(state: BattleState, tiles: Tile[]) {
  if (!state.units.some(u => u.illusion)) return state;
  const units = state.units.map(owner => owner.illusion && tiles.some(t => atIllusion(owner, t))
    ? { ...owner, illusion: undefined } : owner);
  return { ...state, units };
}

export function chillOnEntry(state: BattleState, unit: BattleUnit, tile: Tile, stacks: number) {
  for (const owner of state.units) {
    if (owner.faction !== unit.faction && atIllusion(owner, tile)) stacks = Math.min(3, stacks + 1);
  }
  return stacks;
}

export function isTrickster(unit: BattleUnit) {
  return unit.skills.some(s => s.effect.type === "ice_illusion");
}

export function iceOnRoute(state: BattleState, unit: BattleUnit, route: Tile[]): Partial<BattleUnit> {
  const trickster = isTrickster(unit);
  if (!trickster && !state.units.some(u => u.illusion)) return {};
  const { chill, iced, walked } = unit;
  let stacks = chill ?? 0;
  let freezeWeapon = iced;
  for (const tile of route.slice(1)) {
    stacks = chillOnEntry(state, unit, tile, stacks);
    if (trickster && state.units.some(u => u.faction === unit.faction && atIllusion(u, tile))) freezeWeapon = true;
  }
  return {
    beforeIceMove: { chill, iced, walked }, chill: stacks || undefined, iced: freezeWeapon,
    ...(trickster && { walked: route.length - 1 }),
  };
}

export function leaveIllusion(state: BattleState, user: BattleUnit, skillId: string, cooldown: number) {
  const units = state.units.map(u => u !== user ? u : {
    ...user, illusion: { column: user.column, row: user.row }, iced: true as const,
    iceMove: user.walked ?? 0, hasMoved: false, movedFrom: null, facingBeforeMove: undefined,
    beforeIceMove: undefined, cooldowns: { ...user.cooldowns, [skillId]: cooldown },
  });
  return { ...state, units, undoableUnitId: null };
}
