import type { BattleState, BattleUnit, Tile } from "./battleState";
import { distance } from "./impact";
import { isInBattle } from "./resolution";

export type ShieldElement = "fire" | "ice" | "lightning";
export type Element = ShieldElement | "earth";
export const elementNames = { fire: "Fire", ice: "Ice", lightning: "Lightning", earth: "Earth" };
export type Bond = { ownerId: string; group?: string; element?: Element; leash: number; vanished?: true };
export type CreatureForm = Pick<BattleUnit, "skills" | "weapon" | "attackType"> & {
  element: Element; range: number; leash: number;
};
export type CreatureEvent =
  | { type: "form" | "leave_form"; unitId: string; turn: number; element: Element }
  | { type: "summon"; unitId: string; turn: number; square: Tile; creatureId: string; hp: number }
  | { type: "vanish"; unitId: string; turn: number; reason: "defeated" | "out of reach" | "Summoner down" };

export function normalForm(unit: BattleUnit): BattleUnit {
  if (!unit.form) return unit;
  const { skills, weapon, attackType, range } = unit.form;
  return { ...unit, form: undefined, skills, weapon, attackType, stats: { ...unit.stats, range } };
}

export function spellPayment(state: BattleState, unit: BattleUnit, skill: BattleUnit["skills"][number]) {
  if (!skill.summoner_cost) return;
  const owner = ownerOf(state, unit)!;
  const cost = Math.round(owner.maxHp * skill.summoner_cost);
  return { owner, cost, hpAfter: owner.hp - cost };
}

export function groupId(unit: BattleUnit) {
  if (unit.companion && !unit.companion.mountOnly) return unit.companion.ownerId;
  return unit.creature?.group ?? unit.creature?.ownerId ?? unit.id;
}

export function creatures(state: BattleState, ownerId: string) {
  return state.units.filter(u => u.creature?.ownerId === ownerId && isInBattle(u));
}

export function ownerOf(state: BattleState, unit: BattleUnit) {
  const id = unit.creature?.ownerId ?? groupId(unit);
  return id !== unit.id ? state.units.find(u => u.id === id) : unit;
}

// A completed body can still bind its unfinished partners after selection clears.
export function committedGroup(state: BattleState) {
  if (state.phase !== "ally" || !state.rules.unit_commitment) return;
  for (const body of state.units) {
    const id = groupId(body);
    if (id === body.id || (!isInBattle(body) && !body.hasActed)) continue;
    const group = state.units.filter(u => groupId(u) === id && isInBattle(u));
    if ((body.hasActed || group.some(u => u.hasMoved || u.hasAttacked || u.hasActed)) &&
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
  for (const summoner of state.units.filter(u => u.id === owner.id || u.companion?.ownerId === owner.id)) {
    for (const body of outOfReach(state, summoner.id, summoner)) state = vanish(state, body, "out of reach");
  }
  return state;
}
