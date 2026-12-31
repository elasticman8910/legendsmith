import { gearGains, type Gear, type Gains } from "../../translate/gear";
import { finishEngagement } from "./engagement";
import type { ShieldElement } from "./creatures";
import { frozenSpin } from "./ice";
import { checkVigils } from "./paladin";
import { committedGroup, groupId } from "./creatures";
import { exactStat, growingStats, growthStep, stepUnits, validFocus, type Focus, type Stat } from "./focus";
import { faceOpponents, type Facing } from "./facing";
import { advanceChannels, finishUnusedTurns, finishWait, type Channel, type ChannelEvent } from "./channel";
import { startStatuses, endStatuses, type StatusEvent } from "./status";
import type { Bag } from "../../translate/itemRegistry";
import type { BattleConfig } from "../../translate/battleConfig";
import type { loadRegistries } from "../../translate/registries";
import { equipped, equippedMove, type Weapon } from "../../translate/weapons";
import { equippedSkills, skillsById, type Skill } from "../../translate/skillRegistry";
import { tickDowned, finishBattle, isInBattle } from "./resolution";
export { finishBattle, isInBattle, onBoard } from "./resolution";
import type { Positions } from "./placeUnits";

export type Tile = { column: number; row: number };
type Roster = ReturnType<typeof loadRegistries>["roster"];

export type BattleUnit = {
  slots?: import("./carriedItems").Slots;
  id: string;
  readonly attackType: "physical" | "magic";
  readonly role: string;
  readonly rosterRef: string;
  readonly guest?: true;
  name: string;
  faction: string;
  behavior?: string;
  column: number;
  row: number;
  readonly level?: number;
  wild?: { kind: import("../../translate/registries").WildKind; leader: boolean };
  companion?: import("./riding").Companion;
  borrowed?: import("./beasts").Borrowed;
  hideSpent?: true;
  flies?: true;
  canRide?: true;
  mounted?: true;
  rideRoute?: Tile[];
  mountedSpent?: number;
  creature?: import("./creatures").Bond;
  form?: import("./creatures").CreatureForm;
  readonly exactSpeed: number;
  readonly gear?: Gear;
  readonly gearGains?: Gains;
  readonly statMods?: Partial<BattleUnit["stats"]>;
  stats: Roster["units"][number]["stats"];
  weapon?: Weapon;
  equipment?: string[];
  skills: Skill[];
  creatureSkills?: Skill[];
  unavailableSkills?: Skill[];
  channel?: Channel;
  bleed?: number;
  chill?: number;
  dazzled?: 1 | 2;
  blinded?: true;
  illusion?: Tile;
  iced?: true;
  walked?: number;
  // Move already spent when Ice Illusion was cast. Cleared at the next own phase.
  iceMove?: number;
  beforeIceMove?: Pick<BattleUnit, "iced" | "chill" | "walked" | "ward">;
  promotedLetters?: string;
  challenged?: string;
  hexedUntil?: BattleState["phase"];
  aimBonus?: number;
  fired?: boolean;
  waitingForShot?: boolean;
  pierced?: { cut: number; until: BattleState["phase"] };
  sunderedUntil?: BattleState["phase"];
  silencePhases?: number;
  damagedSinceStart?: true;
  vanished?: true;
  recovery?: number;
  aegis?: number;
  aegisSources?: Record<string, number>;
  lifelink?: string;
  haste?: { base: number; bonus: number };
  quickening?: number;
  ward?: boolean;
  recklessAgain?: true;
  judgment?: number;
  vigil?: string;
  elementalShield?: ShieldElement;
  imbue?: ShieldElement;
  rune?: ShieldElement | "none";
  priorRune?: BattleUnit["rune"];
  shieldChill?: number;
  sanctuary?: number;
  fortifyBonus?: number;
  castFortify?: boolean;
  // hasAttacked locks the action slot for items and support skills too.
  stanceAfterAction?: true;
  confronting?: { priorFacing: Facing };
  edge?: { weapon?: number; spell?: number };
  marks?: string[];
  pinned?: true;
  weakened?: number;
  broodUsed?: true;
  holdFastUsed?: true;
  shield?: { strike?: true; holding?: boolean; fraction: number; priorFacing: Facing };
  stealth?: { hidden: boolean; bonus: number };
  // An entry blocks this phase. Its value counts additional unavailable own turns.
  cooldowns: Record<string, number>;
  downed: boolean;
  fallTurn?: number;
  downCount?: number;
  saved: boolean;
  hp: number;
  maxHp: number;
  defeated: boolean;
  fled: boolean;
  hasMoved: boolean;
  hasAttacked: boolean;
  facing: Facing;
  facingBeforeMove?: Facing;
  movedFrom: Tile | null;
  hasActed: boolean;
};

export type ImpactExtras = {
  downed?: true;
  focus?: string;
  bleedHits?: number;
  weakened?: number;
  packBonus?: number;
  stoopBonus?: number;
  strikes?: number[];
  earthDamage?: number;
  immune?: true;
  immuneIce?: true;
  immuneBonus?: true;
  imbue?: ShieldElement;
  imbuedStaff?: true;
  answered?: ShieldElement;
  halved?: ShieldElement;
  chilledBack?: true;
  dazzledBack?: true;
  immuneBack?: true;
  dazzles?: true;
  blinds?: true;
  burnBlinds?: true;
  extendsDazzle?: true;
  conduct?: { targetId: string; name: string; amount: number }[];
  challenged?: true;
  prayer?: true;
  cleansed?: true;
  cleared?: string[];
  healed?: number;
  statusOnly?: true;
  shared?: { id: string; name: string; damage: number; second?: number };
  sharedBack?: { id: string; name: string; damage: number };
  warded?: true;
  wardedBack?: true;
  wardedConduct?: string[];
  silenced?: true;
  holdFast?: true;
  burnHeld?: true;
  blockedStatus?: string;
  blockedBack?: string;
  backExtendsDazzle?: true;
  burn?: number;
  addedDamage?: number;
  secondAddedDamage?: number;
  iceDamage?: number;
  secondIceDamage?: number;
  chillHits?: number;
  melt?: number;
  burnMelt?: number;
};

export type AttackEvent = ImpactExtras & {
  type: "attack";
  turn: number;
  attackerId: string;
  targetId: string;
  aimedId?: string;
  skill?: string;
  downCount?: number;
  damage: number;
  secondDamage?: number;
  pushed?: boolean;
  targetHpAfter: number;
  defeated: boolean;
};

export type Outcome = "victory" | "defeat";
export type CastEvent = {
  type: "cast";
  released?: true;
  path?: true;
  landing?: Tile;
  stoppedBy?: string;
  turn: number;
  casterId: string;
  followUps: number;
  facing?: Facing;
  skill: string;
  origin: Tile;
  centre: Tile;
  tiles: Tile[];
  hits: (ImpactExtras & { sword?: true } & Pick<AttackEvent, "targetId" | "damage" | "targetHpAfter" | "defeated" | "downCount">)[];
};
type BattleEvent =
  | ChannelEvent | StatusEvent | import("./creatures").CreatureEvent
  | { type: "chill_step"; afterIce: boolean; turn: number; unitId: string; gains: { targetId: string; amount: number; warded?: boolean }[] }
  | { type: "aid"; turn: number; unitId: string; targetId: string; skill: string }
  | { type: "devotion"; turn: number; unitId: string; healed: number; targetId?: string; vigil?: string }
  | { type: "dispel"; turn: number; unitId: string; targetId?: string; square: Tile; removed: string[]; healed?: number }
  | CastEvent
  | AttackEvent
  | { type: "item"; turn: number; unitId: string; targetId: string; hpAfter: number; itemId: string; cleared?: string[]; healed?: number }
  | { type: "heal" | "revive"; turn: number; unitId: string; targetId: string; hpAfter: number; healed?: number; cleared?: string[]; skill: string }
  | { type: "died"; turn: number; unitId: string }
  | { type: "fled"; turn: number; unitId: string; hpAfter: number }
  | { type: "outcome"; turn: number; outcome: Outcome };

export type BattleRules = {
  readonly enemy_ai?: "priority" | "scored";
  readonly second_hit: boolean;
  readonly defeat_rule: "easy" | "fainted" | "downed" | "death";
  readonly unit_commitment: boolean;
  readonly line_of_sight: boolean;
  readonly friendly_fire: boolean;
  readonly action_order: "free" | "move_then_attack";
};

export type BattleState = {
  fixedLevel?: number;
  enemyShift?: number;
  enemySeed?: number;
  enemyDraws?: number;
  formedUp?: boolean;
  quietPhases?: number;
  enemyCouldAdvance?: boolean;
  enemyPhaseStart?: number;
  rubble?: import("./rubble").Rubble[];
  readonly rules: BattleRules;
  objectives: BattleConfig["objectives"];
  exit_triggers: BattleConfig["exit_triggers"];
  outcome: Outcome | null;
  keyDeathId?: string;
  bag: Bag;
  stash?: Bag;
  log: BattleEvent[];
  turn: number;
  readonly firstMover: "ally" | "enemy";
  phase: "ally" | "enemy";
  selectedUnitId: string | null;
  undoableUnitId: string | null;
  beforeWaitTick?: Pick<BattleState, "units" | "log" | "rubble">;
  units: BattleUnit[];
};

export function openingSide(units: BattleUnit[]) {
  // Keep the original rounded comparison unless a Swift piece can affect the race.
  const exact = units.some(u => u.gearGains?.speed);
  function average(side: BattleState["phase"]) {
    const team = units.filter(unit => !unit.creature && !unit.companion && unit.faction === side);
    return team.reduce((total, unit) => total + (exact ? unit.exactSpeed : unit.stats.speed), 0) / team.length;
  }
  return average("enemy") > average("ally") ? "enemy" : "ally";
}

type ClassLine = Pick<Roster["units"][number], "stats" | "focus" | "weapons" | "equipment">;

type History = readonly { from: number; focus: Focus }[];
export type Training = Focus | History;

function isHistory(training: Training): training is History {
  return typeof training[0] === "object";
}

function growthTotal(stat: Stat, level: number, training?: Training) {
  if (!training || !isHistory(training)) return (level - 1) * growthStep(stat, training);
  // Count completed steps only. Changing focus at this level earns nothing yet.
  let total = 0;
  for (const [index, segment] of training.entries()) {
    if (segment.from >= level) break;
    const end = Math.min(level, training[index + 1]?.from ?? level);
    total += (end - segment.from) * growthStep(stat, segment.focus);
  }
  return total;
}

export function statsAtLevel(entry: ClassLine, level: number, mods?: BattleUnit["statMods"], focus: Training | undefined = entry.focus,
  weapon = entry.weapons && equipped(entry.weapons), steps: readonly Stat[] = [], choices: readonly Stat[] = [], gear?: Gear) {
  if (!Number.isInteger(level) || level < 1 || level > 40) {
    throw new RangeError("Level must be a whole number from 1 to 40.");
  }
  if (focus) {
    const valid = isHistory(focus) ? focus.every(s => validFocus(s.focus)) : validFocus(focus);
    if (!entry.focus || !valid) throw new RangeError("Invalid focus.");
  }
  const gains = gear && gearGains(gear, level, weapon?.id);
  const exact = { ...entry.stats, move: equippedMove(entry.stats.move, weapon, entry.equipment) };
  for (const key of growingStats) {
    const total = growthTotal(key, level, focus);
    const count = steps.filter(stat => stat === key).length;
    exact[key] = exactStat(entry.stats[key], total, stepUnits(entry.stats, key, choices) * count);
    if (gains) exact[key] += gains[key] ?? 0;
  }
  const stats = { ...exact };
  for (const key of Object.keys(stats) as (keyof typeof stats)[]) {
    const minimum = key === "magic" || key === "resistance" ? 0 : 1;
    const grown = Math.round(exact[key]);
    stats[key] = Math.max(minimum, Math.round(grown * (mods?.[key] ?? 1)));
  }
  return { stats, exactSpeed: exact.speed, ...(gear && { gear, gearGains: gains }) };
}

export function createUnits(config: Pick<BattleConfig, "units">, positions: Positions, roster: Roster, level = 1): BattleUnit[] {
  const entries = new Map(roster.units.map(unit => [unit.id, unit]));
  const counts = new Map<string, number>();
  for (const unit of config.units) {
    const name = ("name" in unit && unit.name) || entries.get(unit.roster_ref)!.name;
    const key = `${unit.faction}:${name}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const seen = new Map<string, number>();
  return config.units.map(unit => {
    const entry = entries.get(unit.roster_ref)!;
    const { role, skills, attack_type } = entry;
    const name = ("name" in unit && unit.name) || entry.name;
    const mods = "stat_mods" in unit ? unit.stat_mods : undefined;
    const key = `${unit.faction}:${name}`;
    const number = (seen.get(key) ?? 0) + 1;
    seen.set(key, number);
    const prefix = unit.faction === "enemy" && counts.has(`ally:${name}`) ? "Enemy " : "";
    const suffix = counts.get(key)! > 1 ? ` ${number}` : "";
    const { stats, exactSpeed } = statsAtLevel(entry, level, mods);
    const weapon = entry.weapons && equipped(entry.weapons);
    if (weapon) stats.range = weapon.range;
    const learned = skills.map(id => structuredClone(skillsById.get(id)!));
    return {
      ...(weapon && { weapon }),
      ...(entry.equipment && { equipment: [...entry.equipment] }),
      id: unit.id,
      attackType: weapon?.attack_type ?? attack_type ?? "physical",
      role,
      rosterRef: unit.roster_ref,
      ...("guest" in unit && unit.guest && { guest: true as const }),
      level, exactSpeed,
      statMods: mods,
      name: prefix + name + suffix,
      faction: unit.faction,
      behavior: "behavior" in unit ? unit.behavior : undefined,
      ...positions[unit.id],
      stats,
      ...equippedSkills(learned, weapon, entry.equipment),
      cooldowns: {},
      downed: false,
      downCount: 3,
      saved: false,
      defeated: false,
      fled: false,
      hp: stats.hp,
      maxHp: stats.hp,
      hasMoved: false,
      hasAttacked: false,
      facing: unit.faction === "ally" ? "up" : "down",
      movedFrom: null,
      hasActed: false,
    };
  });
}

export function createBattleState(
  config: BattleConfig,
  positions: Positions,
  roster: Roster,
  rules: Partial<BattleRules> = {},
  bag: Bag = [],
  level = 1,
): BattleState {
  const units = faceOpponents(createUnits(config, positions, roster, level));
  const firstMover = openingSide(units);
  return {
    ...(rules.enemy_ai === "scored" && { enemySeed: 1, enemyDraws: 0, formedUp: false, quietPhases: 0 }),
    rules: {
      ...(rules.enemy_ai && { enemy_ai: rules.enemy_ai }),
      second_hit: rules.second_hit ?? false,
      defeat_rule: rules.defeat_rule ?? "fainted",
      action_order: rules.action_order ?? "free",
      unit_commitment: rules.unit_commitment ?? true,
      line_of_sight: rules.line_of_sight ?? true,
      friendly_fire: rules.friendly_fire ?? true,
    },
    bag, turn: 1, firstMover, phase: firstMover, selectedUnitId: null, undoableUnitId: null, units, log: [],
    objectives: config.objectives,
    exit_triggers: config.exit_triggers,
    outcome: null,
  };
}

export function canUndoMove(unit: BattleUnit) {
  return unit.hasMoved && !unit.hasAttacked && !unit.hasActed && unit.movedFrom !== null;
}

export function selectionLocked(state: BattleState, next?: BattleUnit) {
  const group = committedGroup(state);
  if (group) return !next || groupId(next) !== group;
  const selected = state.units.find(unit => unit.id === state.selectedUnitId);
  if (!selected || selected.hasActed) return false;
  return state.rules.unit_commitment
    ? !!selected.recklessAgain || !!selected.mountedSpent || selected.hasMoved || selected.hasAttacked || selected.iceMove !== undefined
    : canUndoMove(selected);
}

export function deselect(state: BattleState): BattleState {
  if (state.outcome || state.selectedUnitId === null || selectionLocked(state)) return state;
  return { ...state, selectedUnitId: null };
}

export function selectUnit(state: BattleState, unitId: string): BattleState {
  const unit = state.units.find(unit => unit.id === unitId);
  if (state.outcome || state.phase !== "ally" || selectionLocked(state, unit)) return state;
  if (!unit || unit.companion?.mountOnly || !isInBattle(unit) || unit.faction !== "ally" || unit.hasActed) return state;
  if (state.selectedUnitId === unitId) return deselect(state);
  return { ...state, selectedUnitId: unitId };
}

export function waitUnit(state: BattleState): BattleState {
  return state.selectedUnitId === null ? state : waitUnitById(state, state.selectedUnitId);
}

export function waitUnitById(state: BattleState, id: string): BattleState {
  if (state.outcome || state.phase !== "ally") return state;
  const ally = state.units.find(unit => unit.id === id);
  if (state.selectedUnitId !== id && selectionLocked(state, ally)) return state;
  if (!ally || ally.companion?.mountOnly || ally.faction !== "ally" || !isInBattle(ally) || ally.hasActed || ally.chill === 3) return state;
  const units = state.units.map(unit => unit === ally ? { ...unit, hasActed: true } : unit);
  return finishWait({ ...state, selectedUnitId: null, undoableUnitId: id, units }, id);
}

export function allAlliesFinished(state: BattleState) {
  const allies = state.units.filter(unit => !unit.companion?.mountOnly && unit.faction === "ally" && isInBattle(unit));
  return allies.length > 0 && allies.every(unit => unit.hasActed || (unit.chill === 3 && !frozenSpin(unit)));
}

export function endPhase(state: BattleState): BattleState {
  if (state.outcome) return state;
  state = finishUnusedTurns(state);
  if (state.outcome) return state;
  if (state.rules.enemy_ai === "scored") {
    state = state.phase === "enemy" ? finishEngagement(state) : { ...state, enemyPhaseStart: state.log.length };
  }
  state = endStatuses(state);
  if (state.rules.defeat_rule === "downed" || state.rules.defeat_rule === "easy") {
    state = checkVigils(tickDowned(state));
    if (state.outcome) return state;
  }
  const turnComplete = state.phase !== state.firstMover;
  if (turnComplete && state.objectives.win.some(
    goal => goal.type === "survive_turns" && state.turn >= goal.turns
  )) {
    return finishBattle(state, "victory");
  }
  const phase = state.phase === "ally" ? "enemy" : "ally";
  const units = state.units.map(unit => {
    if (unit.faction !== phase) return unit;
    const cooldowns: Record<string, number> = {};
    for (const [id, turns] of Object.entries(unit.cooldowns)) {
      if (turns > 0) cooldowns[id] = turns - 1;
    }
    return { ...unit, ...(unit.canRide && { rideRoute: undefined, mountedSpent: undefined }), cooldowns, hasActed: !!unit.companion?.mountOnly, hasMoved: false, hasAttacked: false, movedFrom: null,
      facingBeforeMove: undefined, priorRune: undefined, stanceAfterAction: undefined };
  });
  return advanceChannels(startStatuses({
    ...state, beforeWaitTick: undefined,
    turn: turnComplete ? state.turn + 1 : state.turn,
    phase,
    selectedUnitId: null,
    undoableUnitId: null,
    units,
  }));
}
