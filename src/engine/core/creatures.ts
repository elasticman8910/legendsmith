import type { BattleState, BattleUnit, Tile } from "./battleState";
import { distance } from "./impact";
import { isInBattle } from "./resolution";

export type Element = "fire" | "ice";
export type Bond = { ownerId: string; element: Element; leash: number; vanished?: true };
export type CreatureEvent =
  | { type: "summon"; unitId: string; turn: number; square: Tile; creatureId: string; hp: number }
  | { type: "vanish"; unitId: string; turn: number; reason: "defeated" | "out of reach" | "Summoner down" };

export function groupId(unit: BattleUnit) {
  return unit.creature?.ownerId ?? unit.id;
}

export function creatures(state: BattleState, ownerId: string) {
  return state.units.filter(u => u.creature?.ownerId === ownerId && isInBattle(u));
}

export function ownerOf(state: BattleState, unit: BattleUnit) {
  return unit.creature ? state.units.find(u => u.id === groupId(unit)) : unit;
}

// A completed body can still bind its unfinished partners after selection clears.
export function committedGroup(state: BattleState) {
  if (state.phase !== "ally" || !state.rules.unit_commitment) return;
  for (const body of state.units) {
    if (!body.creature || !isInBattle(body)) continue;
    const id = body.creature.ownerId;
    const group = state.units.filter(u => groupId(u) === id && isInBattle(u));
    if (group.some(u => u.hasMoved || u.hasAttacked || u.hasActed) &&
        group.some(u => !u.hasActed && u.chill !== 3)) return id;
  }
}

export function outOfReach(state: BattleState, ownerId: string, destination: Tile) {
  return creatures(state, ownerId).filter(u => distance(u, destination) > u.creature!.leash);
}

// Keep the last square and identity for follow spells, playback and log references.
function vanish(state: BattleState, unit: BattleUnit, reason: Extract<CreatureEvent, { type: "vanish" }>["reason"]): BattleState {
  return {
    ...state,
    units: state.units.map(u => u !== unit ? u : {
      ...u, hp: 0, defeated: true, creature: { ...unit.creature!, vanished: true as const },
    }),
    log: [...state.log, { type: "vanish", unitId: unit.id, turn: state.turn, reason }],
  };
}

export function checkBonds(state: BattleState) {
  for (const body of state.units) {
    if (!body.creature || body.creature.vanished) continue;
    if (!body.hp) state = vanish(state, body, "defeated");
    else if (!isInBattle(ownerOf(state, body)!)) state = vanish(state, body, "Summoner down");
  }
  return state;
}

export function endGroup(state: BattleState, owner: BattleUnit) {
  for (const body of outOfReach(state, owner.id, owner)) state = vanish(state, body, "out of reach");
  return state;
}
