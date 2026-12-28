import { canChill } from "./runes";
import { isInBattle } from "./resolution";
import type { BattleState, BattleUnit, Tile } from "./battleState";

export { chillNames } from "./statusEffects";

export function moveLeft(unit: BattleUnit, stacks = unit.chill ?? 0) {
  if (unit.pinned || unit.companion?.mountOnly) return 0;
  const fleet = !unit.mounted && unit.skills.find(s => s.effect.type === "fleet")?.effect;
  const move = unit.stats.move + (unit.quickening ?? 0) + (fleet && fleet.type === "fleet" ? fleet.move : 0);
  const limit = stacks >= 2 ? 0 : stacks ? Math.max(1, Math.floor(move / 2)) : move;
  return Math.max(0, limit - (unit.iceMove ?? 0) - (unit.mountedSpent ?? 0));
}

export function canUseAction(unit: BattleUnit, skill?: BattleUnit["skills"][number]) {
  return (unit.chill !== 3 || skill?.area?.shape === "whirlwind") && unit.iceMove === undefined;
}

export function frozenSpin(unit: BattleUnit) {
  return unit.chill === 3 && !unit.silencePhases && !unit.channel && !unit.hasAttacked &&
    unit.skills.some(s => s.area?.shape === "whirlwind" && !Object.hasOwn(unit.cooldowns, s.id));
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
  if (unit.flies || !canChill(unit)) return stacks;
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
  let ward = unit.ward;
  let freezeWeapon = iced;
  for (const tile of route.slice(1)) {
    const entered = chillOnEntry(state, unit, tile, stacks);
    if (ward && entered > stacks) ward = false;
    else stacks = entered;
    if (trickster && state.units.some(u => u.faction === unit.faction && atIllusion(u, tile))) freezeWeapon = true;
  }
  return {
    beforeIceMove: { chill, iced, walked, ward: unit.ward }, ward, chill: stacks || undefined, iced: freezeWeapon,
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

export function passesEnemies(unit: BattleUnit) {
  return unit.iceMove !== undefined || !!(unit.stealth && !unit.stealth.hidden);
}

export function chillStepActive(unit: BattleUnit) {
  return passesEnemies(unit) && unit.skills.some(s => s.effect.type === "chill_step");
}

// Route visits, rather than distinct squares, determine the gains. Show only
// stacks that fit, so the preview, actual change and undo use the same amounts.
export function crossingGains(state: BattleState, unit: BattleUnit, route: Tile[]) {
  const gains = new Map<BattleUnit, number>();
  if (!chillStepActive(unit)) return gains;
  for (const tile of route.slice(1)) {
    const target = state.units.find(u => u.faction !== unit.faction && isInBattle(u)
      && u.column === tile.column && u.row === tile.row);
    if (!target || !canChill(target)) continue;
    const added = gains.get(target) ?? 0;
    if (target.ward && !gains.has(target)) gains.set(target, 0);
    else if ((target.chill ?? 0) + added < 3) gains.set(target, added + 1);
  }
  return gains;
}

export function chillCrossings(state: BattleState, unit: BattleUnit, route: Tile[]): BattleState {
  const changes = crossingGains(state, unit, route);
  if (!changes.size) return state;
  const gains = Array.from(changes, ([target, amount]) => ({ targetId: target.id, amount, ...(target.ward && { warded: true }) }));
  const units = state.units.map(u => changes.has(u) ? { ...u, ...(u.ward && { ward: false }), chill: (u.chill ?? 0) + changes.get(u)! || undefined } : u);
  return { ...state, units, log: [...state.log, {
    type: "chill_step", unitId: unit.id, turn: state.turn, afterIce: unit.iceMove !== undefined, gains,
  }] };
}

export function undoCrossings(state: BattleState, unit: BattleUnit): BattleState {
  const entry = state.log.at(-1);
  if (!unit.movedFrom || entry?.type !== "chill_step" || entry.unitId !== unit.id ||
      entry.turn !== state.turn || entry.afterIce !== (unit.iceMove !== undefined)) return state;
  const units = state.units.map(u => {
    const gain = entry.gains.find(g => g.targetId === u.id);
    return gain ? { ...u, ...(gain.warded && { ward: true }), chill: ((u.chill ?? 0) - gain.amount) || undefined } : u;
  });
  return { ...state, units, log: state.log.slice(0, -1) };
}
