import { howlTargets } from "./support";
import { atEdge, engagement, formationLine } from "./engagement";
import { enemyWeights as weights } from "../../translate/enemyWeights";
import { isPassive, type Skill } from "../../translate/skillRegistry";
import { areaCentres, previewArea } from "./area";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { spellPayment } from "./creatures";
import { strikeCost } from "./hybridStrikes";
import { finishUnitTurn, releasePreview } from "./channel";
import { attackOptions, attackUnitById, canStrikeIllusion, distance, strikeIllusion } from "./combat";
import { threats, exposure } from "./enemyExposure";
import { changes, movesCaster, positioning, role } from "./enemyScore";
import { possibleMoves } from "./movement";
import { isInBattle } from "./resolution";
import { rubbleAt } from "./rubble";
import { previewRubble, rubbleTargets } from "./rubbleAttack";
import { hasWaitChoice, raiseShield } from "./shield";
import { formExit, rideChoices, runeChoices, specialChoices } from "./enemyChoices";
import { statusEffects } from "./statusEffects";
import { canTarget } from "./status";

type Plan = { result: BattleState; skill?: Skill; extraCost?: number };
type Candidate = Plan & {
  healsTeammate: boolean; helpsPlayerMore: boolean; ahead: boolean; closer: boolean;
  score: number; downs: number; damage: number; left: number; steps: number;
};
const find = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

// A roar also draws a lone foe away from a lower-HP ally in its attack range.
function usefulCall(state: BattleState, user: BattleUnit, skill: Skill) {
  const limits = weights.beasts;
  const effect = skill.effect;
  if (effect.type === "howl") return howlTargets(state, user, effect.radius)
    .filter(u => (u.haste?.bonus ?? 0) < user.exactSpeed * effect.fraction).length >= limits.howlAllies;
  if (effect.type === "brood") return !user.broodUsed && state.units.some(u =>
    u.faction !== user.faction && isInBattle(u) && distance(user, u) <= limits.broodReach);
  if (skill.id !== "roar" || skill.area?.shape !== "radius") return true;
  const radius = skill.area.size;
  const foes = state.units.filter(u => isInBattle(u) && u.faction !== user.faction && distance(user, u) <= radius);
  return foes.length >= limits.roarEnemies || foes.some(foe => state.units.some(u =>
    u.faction === user.faction && isInBattle(u) && u.hp < user.hp && distance(u, foe) <= foe.stats.range));
}

// Each plan is an actual immutable engine result. Nothing is replayed with
// different legality or damage rules once the chooser selects its turn.
function* actions(s: BattleState, user: BattleUnit): Generator<Plan> {
  const id = user.id;
  if (user.hasActed || user.hasAttacked || user.channel || user.chill === 3) return;
  for (const { aimed } of attackOptions(s, id)) yield { result: attackUnitById(s, id, aimed.id) };
  for (const u of s.units) {
    if (u.illusion && canStrikeIllusion(s, user, u.illusion)) yield { result: strikeIllusion(s, id, u.illusion) };
  }
  for (const tile of rubbleTargets(s, user)) yield { result: previewRubble(s, user, tile)!.result };
  if (user.silencePhases || user.iceMove !== undefined) return;
  yield* formExit(s, user);
  for (const skill of user.skills) {
    if (skill.end_turn || isPassive(skill.effect.type) || Object.hasOwn(user.cooldowns, skill.id)) continue;
    if (!usefulCall(s, user, skill)) continue;
    if (skill.area) {
      for (const tile of areaCentres(user, skill, s)) {
        const cast = previewArea(s, id, skill.id, tile);
        if (!cast) {
          // Challenge can rule out the left shove without ruling out the right one.
          if (skill.area.shape === "rush" && user.challenged) {
            const right = previewArea(s, id, skill.id, tile, "right");
            if (right) yield { result: right.result, skill };
          }
          continue;
        }
        yield { result: cast.result, skill };
        // Some area previews expose a second choice after the initial aim.
        const landings = "blink" in cast ? cast.blink.choices : "plan" in cast ? cast.plan?.choices : undefined;
        for (const landing of landings?.slice(1) ?? []) {
          const other = previewArea(s, id, skill.id, tile, undefined, landing);
          if (other) yield { result: other.result, skill };
        }
        if ("rush" in cast) {
          const other = previewArea(s, id, skill.id, tile, "right");
          if (other) yield { result: other.result, skill };
        }
        if ("leap" in cast) {
          for (const target of cast.leap.targets.slice(1)) {
            const other = previewArea(s, id, skill.id, tile, target.id);
            if (other) yield { result: other.result, skill };
          }
        }
        if (!skill.channel || !skill.range || user.blinded) continue;
        const target = s.units.find(u => canTarget(user, u) && !distance(u, tile));
        if (target) {
          const locked = previewArea(s, id, skill.id, tile, target.id);
          if (locked) yield { result: locked.result, skill };
        }
      }
    } else {
      for (const result of specialChoices(s, user, skill)) yield { result, skill };
      for (const tile of rubbleTargets(s, user, skill)) yield { result: previewRubble(s, user, tile, skill)!.result, skill };
    }
  }
}

function* endings(s: BattleState, id: string) {
  const u = find(s, id);
  if (!isInBattle(u) || u.hasActed || s.outcome) {
    yield s;
    return;
  }
  if (hasWaitChoice(u)) {
    for (const facing of ["up", "down", "left", "right"] as const) {
      for (const hold of [false, true, "confront"] as const) {
        const raised = raiseShield(s, facing, id, hold);
        if (raised !== s) yield raised;
      }
    }
  }
  const units = s.units.map(unit => unit === u ? { ...u, hasActed: true, movedFrom: null } : unit);
  yield finishUnitTurn({ ...s, units }, id);
}

// A cast can automatically finish a turn, ending Recovery, clearing chill
// or ticking another caster's countdown. None makes an empty cast useful.
function changedBoard(before: BattleState, after: BattleState, skill?: Skill) {
  if (skill?.effect.type === "time_slip") return before.units.some((u, i) =>
    u.channel && !after.units[i].channel || Object.keys(u.cooldowns).some(k => u.cooldowns[k] !== after.units[i].cooldowns[k]));
  if (skill?.effect.type === "haste") return before.units.some((u, i) => after.units[i].exactSpeed > u.exactSpeed);
  if (skill?.effect.type === "summon") return true;
  if (skill?.effect.type === "sacrifice") return before.units.some((u, i) =>
    after.units[i].hp > u.hp || statusEffects.some(e => e.disposition === "harmful" && u[e.field] && !after.units[i][e.field]));
  const event = after.log[before.log.length];
  const miss = event?.type === "cast" && !event.hits.length;
  if (before.rubble !== after.rubble) {
    // Building counts anywhere. For a broken stack, check ownership before the hit.
    if (after.rubble?.some(r => r.stacks > (rubbleAt(before, r)?.stacks ?? 0))) return true;
    if (before.rubble?.some(r => r.stacks > (rubbleAt(after, r)?.stacks ?? 0) &&
        before.units.some(u => u.id === r.ownerId && u.faction !== before.phase))) return true;
  }
  if (before.units.length !== after.units.length) return true;
  return before.units.some((u, i) => {
    const v = after.units[i];
    if (u === v) return false;
    if (u.illusion !== v.illusion && (v.illusion || u.faction !== before.phase)) return true;
    return !miss && (u.id !== v.id || u.hp !== v.hp || (!u.recovery && !!v.recovery) ||
      u.ward !== v.ward || statusEffects.some(({ field }) => u[field] !== v[field]));
  });
}

function* turns(state: BattleState, user: BattleUnit, gap: (square: Tile) => number): Generator<Plan> {
  const id = user.id;
  const ordinary = [state, ...possibleMoves(state, user)];
  const walks = user.canRide ? [...ordinary, ...rideChoices(ordinary, user)] : ordinary;
  const closest = Math.min(...walks.map(s => gap(find(s, id))));
  for (const s of walks) {
    // Waiting always survives the skill filter, even when no move is legal.
    for (const choice of runeChoices(s, id)) {
      for (const result of endings(choice, id)) yield { result };
    }
    for (const action of actions(s, find(s, id))) {
      const { skill } = action;
      const actor = find(action.result, id);
      if (skill?.effect.type === "ice_illusion") {
        // The remaining action is restricted to a normal attack. The engine
        // deducts any distance walked before placing the illusion.
        for (const next of turns(action.result, actor, gap)) yield { result: next.result, skill };
        continue;
      }
      if (actor.recklessAgain) {
        // A kill restores movement and allows exactly one more strike.
        for (const next of turns(action.result, actor, gap)) {
          yield { result: next.result, skill, extraCost: next.skill ? strikeCost(next.skill, actor) : 0 };
        }
        continue;
      }
      const empty = skill && !skill.channel && !changedBoard(s, action.result, skill);
      if (empty && !movesCaster(skill, user)) continue;
      const finishes = [action.result];
      if (!actor.hasMoved && !action.result.outcome) {
        finishes.push(...possibleMoves(action.result, find(action.result, id)));
      }
      for (const finish of finishes) {
        if (empty && gap(find(finish, id)) >= closest) continue;
        if (user.canRide && !find(finish,id).mounted) {
          for (const mounted of rideChoices([finish], user)) {
            for (const result of endings(mounted, id)) yield { skill, result };
          }
        }
        for (const choice of runeChoices(finish, id)) {
          for (const result of endings(choice, id)) yield { skill, result };
        }
      }
    }
  }
}

export function* candidates(state: BattleState, user: BattleUnit): Generator<Candidate> {
  const beat = engagement(state.quietPhases);
  const position = positioning(user, state.units, beat);
  const forming = beat.lead && !state.formedUp;
  const { leaders, line, gap } = formationLine(state);
  const leading = leaders.includes(user);
  const incoming = threats();
  for (const { result: preview, skill, extraCost = 0 } of turns(state, user, gap)) {
    const result = preview.selectedUnitId ? { ...preview, selectedUnitId: null } : preview;
    const end = find(result, user.id);
    const effect = skill?.effect;
    const payment = skill && spellPayment(state, user, skill);
    const cost = effect?.type === "summon" ? (end.form ? 0 : Math.round(user.maxHp * effect.cost))
      : payment?.cost ?? (effect && "cost" in effect ? Math.ceil(user.maxHp * effect.cost)
      : skill ? strikeCost(skill, user) + extraCost : 0);
    const actual = changes(state, result, payment?.owner.id ?? user.id, cost, effect?.type, beat.setup);
    const projected = skill?.channel && end.channel && releasePreview(result, end);
    if (skill?.channel && (!projected || !changedBoard(result, projected.result))) continue;
    const future = projected && changes(result, projected.result, user.id, 0, effect?.type);
    const helpsPlayerMore = effect?.type === "prayer" && (future?.score ?? 0) < 0;
    const damage = actual.damage + (future?.damage ?? 0);
    let score = actual.score + (future?.score ?? 0) * weights.countdown;
    if (skill) score += (weights.setup[skill.id] ?? 0) * beat.setup;
    if (effect?.type === "summon") score += beat.setup * user.maxHp *
      (end.form ? weights.form : weights.summon);
    if (end.confronting && !user.confronting) score += beat.setup * weights.setup.confront;
    for (const unit of actual.covered) if (incoming(result, unit)) score += beat.setup * weights.protection * unit.maxHp;
    if (isInBattle(end)) {
      score += position(end, damage > 0);
      if (forming && leading && atEdge(result, end, incoming)) score += weights.position.edge * end.maxHp;
      score -= beat.caution * exposure(end.hp, end.maxHp, incoming(result, end));
    }
    yield { result, skill, score, damage, helpsPlayerMore, healsTeammate: !!future?.healedTeammate,
      ahead: forming && !leading && gap(end) < line, closer: gap(end) < gap(user), steps: distance(user, end),
      downs: actual.downs + (future?.downs ?? 0), left: Math.min(actual.left, future?.left ?? Infinity) };
  }
}

// Stateless Mulberry32 draw. The initial seed and cursor serialize with the board.
function draw(seed: number, cursor: number) {
  let t = (seed + Math.imul(cursor + 1, 0x6D2B79F5)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Score every turn first. A formation commits by choosing within a
// smaller set of plans, so all the normal priorities and seed still apply.
export function committedPlans(state: BattleState, user: BattleUnit, plans: Candidate[]) {
  if (!state.formedUp) return plans;
  const { gap } = formationLine(state);
  const start = gap(user);
  const remaining = (c: Candidate) => gap(find(c.result, user.id));
  const team = state.units.filter(u => u.faction === user.faction && isInBattle(u));
  const job = role(user, team);
  // Damage includes the projected landing of a countdown. An actual
  // supporting heal or revival counts even if the healer walks away.
  const hit = (c: Candidate) => c.damage > 0 || (job === "support" &&
    (c.healsTeammate || (c.skill?.effect.type === "heal" || c.skill?.effect.type === "revive") &&
    state.units.some(u => u.faction === user.faction && u !== user && find(c.result, u.id)?.hp > u.hp)));
  const hits = plans.filter(hit);
  if (!state.quietPhases) {
    if (hits.length && start > user.stats.range) return hits;
    if (job === "support" || job === "ranged") return plans;
    if (user.hp < user.maxHp * weights.retreatBelow &&
        team.some(u => u.skills.some(s => s.effect.type === "heal"))) return plans;
    const hold = plans.filter(c => hit(c) || remaining(c) <= start);
    return hold.length ? hold : plans;
  }
  if (hits.length) return hits;
  // A ranged unit can make progress without closing to melee. Let it
  // choose an approach within one move and an ordinary shot of contact.
  if (job === "ranged") {
    const reach = user.stats.move + user.stats.range;
    const progress = plans.filter(c => remaining(c) < start && remaining(c) <= reach);
    if (progress.length) return progress;
  }
  const closest = Math.min(...plans.map(remaining));
  return plans.filter(c => remaining(c) === closest);
}

export function scoredTurn(state: BattleState, user: BattleUnit) {
  // A net benefit to the player cannot qualify for commitment or a near tie.
  const all = Array.from(candidates(state, user)).filter(c => !c.helpsPlayerMore);
  const behind = all.filter(c => !c.ahead);
  const legal = behind.length ? behind : all;
  const calls = all.filter(c => c.skill && ["howl", "brood", "roar"].includes(c.skill.id));
  const options = calls.length ? calls : committedPlans(state, user, legal);
  const enemyCouldAdvance = state.enemyCouldAdvance || legal.some(c => c.closer);
  const best = options.reduce((v, c) => Math.max(v, c.score), -Infinity);
  const floor = best - Math.max(weights.band.minimum, Math.abs(best) * weights.band.fraction);
  const band = options.filter(c => c.score >= floor).sort((a, b) =>
    b.score - a.score || b.downs - a.downs || b.damage - a.damage || a.left - b.left || a.steps - b.steps);
  if (band.length === 1) return { ...band[0].result, enemyCouldAdvance };
  const cursor = state.enemyDraws ?? 0;
  const index = Math.floor(draw(state.enemySeed ?? 1, cursor) ** weights.band.rankPower * band.length);
  return { ...band[index].result, enemyCouldAdvance, enemyDraws: cursor + 1 };
}
