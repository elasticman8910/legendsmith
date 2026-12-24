import type { BattleState, BattleUnit, Tile } from "./battleState";
import type { Skill } from "../../translate/skillRegistry";
import { creatures, type Element } from "./creatures";
import { distance, effectiveDefense, effectiveResistance } from "./impact";
import { neighbors, stepAccess } from "./reachability";
import { spendAction } from "./combat";
import { canUseAction } from "./ice";
import { isInBattle } from "./resolution";

export function summonOptions(state: BattleState, user: BattleUnit, skill: Skill) {
  const effect = skill.effect;
  if (effect.type !== "summon") return null;
  const cost = Math.round(user.maxHp * effect.cost);
  const active = creatures(state, user.id);
  const elements = effect.elements.filter(e => !active.some(u => u.creature!.element === e));
  const tiles = neighbors(user).filter(t => stepAccess(state, user, t) === "stop");
  const status = user.hp <= cost ? "Needs more than " + cost + " HP"
    : !elements.length ? "Both creatures summoned" : !tiles.length ? "No free square" : "Ready";
  return { cost, elements, tiles, status };
}

export function previewSummon(state: BattleState, element: Element, square: Tile) {
  const user = state.units.find(u => u.id === state.selectedUnitId);
  const skill = user?.skills.find(s => s.effect.type === "summon");
  if (!user || !skill || skill.effect.type !== "summon" || state.outcome || state.phase !== "ally" ||
      user.faction !== state.phase || !isInBattle(user) || !canUseAction(user) || user.channel ||
      user.silencePhases || user.hasAttacked || user.hasActed) return null;
  const options = summonOptions(state, user, skill)!;
  const tile = options.tiles.find(t => distance(t, square) === 0);
  if (options.status !== "Ready" || !options.elements.includes(element) || !tile) return null;
  const hp = options.cost;
  const creature: BattleUnit = {
    id: user.id + "_" + element + "_" + state.units.length,
    name: element === "fire" ? "Fire creature" : "Ice creature",
    creature: { element, ownerId: user.id, leash: skill.effect.leash },
    role: "caster", rosterRef: "creature", faction: user.faction, ...tile, facing: user.facing,
    hp, maxHp: hp, exactSpeed: user.exactSpeed, attackType: "magic",
    stats: { ...user.stats, hp, defense: effectiveDefense(user), resistance: effectiveResistance(user),
      range: skill.effect.attack_range },
    skills: [], cooldowns: {}, hasActed: false, hasAttacked: false, hasMoved: false,
    movedFrom: null, downed: false, saved: false, defeated: false, fled: false,
  };
  const hpAfter = user.hp - hp;
  const units = state.units.map(u => u === user ? { ...u, hp: hpAfter } : u);
  const result = spendAction({
    ...state, units: [...units, creature],
    log: [...state.log, { type: "summon", turn: state.turn, unitId: user.id, creatureId: creature.id, square: tile, hp }],
  }, user.id, user, skill);
  return { user, creature, cost: hp, hpAfter, result };
}
