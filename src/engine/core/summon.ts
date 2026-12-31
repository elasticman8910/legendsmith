import type { BattleState, BattleUnit, Tile } from "./battleState";
import { skillRules, startingSpell, type Skill } from "../../translate/skillRegistry";
import { beastBuild, beasts, startingStealth } from "../../translate/beastChoice";
import { revealHidden } from "./beasts";
import { groupId, creatures, elementNames, type Element } from "./creatures";
import { distance } from "./impact";
import { neighbors, stepAccess } from "./reachability";
import { damagedUnit, spendAction } from "./combat";
import { canUseAction } from "./ice";
import { isInBattle, resolveBattle } from "./resolution";
import { clearOnFall } from "./status";
import { advanceChannels } from "./channel";

function creatureSpells(user: BattleUnit, element: Element) {
  const first = skillRules.skills.find(s => startingSpell(s) && s.element === element)!;
  const second = user.creatureSkills?.find(s => s.element === element);
  return second ? [first, second] : [first];
}

function ready(state: BattleState, unit: BattleUnit) {
  return !state.outcome && unit.faction === state.phase && isInBattle(unit)
    && canUseAction(unit) && !unit.channel && !unit.silencePhases && !unit.hasAttacked && !unit.hasActed;
}

export function summonOptions(state: BattleState, user: BattleUnit, skill: Skill) {
  const effect = skill.effect;
  if (effect.type !== "summon") return null;
  const cost = Math.round(user.maxHp * effect.cost);
  const active = creatures(state, user.id);
  const elements = active.length >= 2 ? [] : effect.elements.filter(e => !active.some(u => u.creature!.element === e));
  const form = user.hp <= cost;
  const tiles = form ? [] : neighbors(user).filter(t => stepAccess(state, user, t) === "stop");
  const status = !elements.length ? "Both creatures summoned" : !form && !tiles.length ? "No free square" : "Ready";
  return { cost, elements, tiles, status, form };
}

export function previewSummon(state: BattleState, element: Element, square: Tile) {
  const user = state.units.find(u => u.id === state.selectedUnitId);
  const skill = user?.skills.find(s => s.effect.type === "summon");
  if (!user || !skill || skill.effect.type !== "summon" || !ready(state, user)) return null;
  const options = summonOptions(state, user, skill)!;
  const tile = options.tiles.find(t => distance(t, square) === 0);
  if (options.status !== "Ready" || !options.elements.includes(element) || !tile) return null;
  const hp = options.cost;
  const creature: BattleUnit = {
    id: user.id + "_" + element + "_" + state.units.length,
    name: elementNames[element] + " creature",
    creature: { element, ownerId: user.id, leash: skill.effect.leash },
    role: "caster", rosterRef: "creature", faction: user.faction, ...tile, facing: user.facing,
    hp, maxHp: hp, exactSpeed: user.exactSpeed, attackType: "magic",
    // Temporary bonuses and cuts stay on their recipient.
    stats: { ...user.stats, hp, range: skill.effect.attack_range },
    skills: creatureSpells(user, element), cooldowns: {}, hasActed: false, hasAttacked: false, hasMoved: false,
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

// Form is a change of kit on the party member, never an extra body.
export function previewForm(state: BattleState, element: Element) {
  const user = state.units.find(u => u.id === state.selectedUnitId);
  const skill = user?.skills.find(s => s.effect.type === "summon");
  if (!user || !skill || skill.effect.type !== "summon" || !ready(state, user)) return null;
  const options = summonOptions(state, user, skill)!;
  if (!options.form || !options.elements.includes(element)) return null;
  const { weapon, attackType, skills, stats } = user;
  const changed: BattleUnit = {
    ...user, form: { element, weapon, attackType, skills, range: stats.range, leash: skill.effect.leash },
    ...(element === "lightning" && { dazzled: undefined, blinded: undefined }),
    weapon: undefined, attackType: "magic", skills: creatureSpells(user, element),
    stats: { ...stats, range: skill.effect.attack_range },
  };
  const result = spendAction({
    ...state, units: state.units.map(u => u === user ? changed : u),
    log: [...state.log, { type: "form", turn: state.turn, unitId: user.id, element }],
  }, user.id, user, skill);
  return { user, cost: options.cost, element, result };
}

export function leaveForm(state: BattleState) {
  const user = state.units.find(u => u.id === state.selectedUnitId);
  if (!user?.form || !ready(state, user)) return state;
  const fallen = damagedUnit(state, user, 0);
  const next: BattleState = {
    ...state, selectedUnitId: null, undoableUnitId: null, beforeWaitTick: undefined,
    units: state.units.map(u => u === user ? { ...fallen, hasActed: true, movedFrom: null } : u),
    log: [...state.log, { type: "leave_form", turn: state.turn, unitId: user.id, element: user.form.element }],
  };
  if (fallen.defeated) next.log.push({ type: "died", turn: state.turn, unitId: user.id });
  return advanceChannels(resolveBattle(clearOnFall(next)), user.id);
}

export function broodTiles(state: BattleState, user: BattleUnit, count: number) {
  return user.broodUsed ? [] : neighbors(user).filter(t => stepAccess(state, user, t) === "stop").slice(0, count);
}

export function brood(state: BattleState, user: BattleUnit, effect: Extract<Skill["effect"], { type: "brood" }>) {
  const tiles = broodTiles(state, user, effect.count);
  const units = state.units.map(u => u === user ? { ...u, broodUsed: true as const } : u);
  const log = [...state.log];
  const build = beastBuild(beasts.find(b => b.id === "spider")!, user.level!, 1);
  const hp = Math.max(1, Math.round(user.maxHp * effect.fraction));
  const attack = Math.max(1, Math.round(user.stats.attack * effect.fraction));
  for (const square of tiles) {
    const id = user.id + "_spiderling_" + units.length;
    units.push({
      ...build, ...startingStealth(build.skills), ...square, id, name: "Spiderling",
      creature: { ownerId: user.id, group: groupId(user), leash: effect.leash },
      role: "melee", rosterRef: "spider", faction: user.faction, facing: user.facing,
      hp, maxHp: hp, attackType: "physical", stats: { ...build.stats, hp, attack },
      cooldowns: {}, hasActed: false, hasAttacked: false, hasMoved: false,
      movedFrom: null, downed: false, saved: false, defeated: false, fled: false,
    });
    log.push({ type: "summon", turn: state.turn, unitId: user.id, creatureId: id, square, hp });
  }
  return { tiles, next: revealHidden({ ...state, units, log }) };
}
