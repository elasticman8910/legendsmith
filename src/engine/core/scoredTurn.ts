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
import { previewSkillById, skillOptions } from "./skills";
import { statusEffects } from "./statusEffects";
import { canTarget } from "./status";

type Plan = { result: BattleState; skill?: Skill };
type Candidate = Plan & {
  healsTeammate: boolean; helpsPlayerMore: boolean; ahead: boolean; closer: boolean;
  score: number; downs: number; damage: number; left: number; steps: number;
};
const find = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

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
  if (user.silencePhases) return;
  for (const skill of user.skills) {
    if (skill.end_turn || isPassive(skill.effect.type) || Object.hasOwn(user.cooldowns, skill.id)) continue;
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
      for (const { aimed } of skillOptions(s, id, skill.id)) {
        const p = previewSkillById(s, id, skill.id, aimed.id);
        if (p) yield { result: p.result, skill };
      }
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
function changedBoard(before: BattleState, after: BattleState) {
  const event = after.log[before.log.length];
  const miss = event?.type === "cast" && !event.hits.length;
  if (before.rubble !== after.rubble && ((before.rubble?.length ?? 0) !== (after.rubble?.length ?? 0) ||
      after.rubble?.some(r => rubbleAt(before, r)?.stacks !== r.stacks))) return true;
  if (before.units.length !== after.units.length) return true;
  return before.units.some((u, i) => {
    const v = after.units[i];
    if (u === v) return false;
    if (u.illusion !== v.illusion) return true;
    return !miss && (u.id !== v.id || u.hp !== v.hp || (!u.recovery && !!v.recovery) ||
      u.ward !== v.ward || statusEffects.some(({ field }) => u[field] !== v[field]));
  });
}

function* turns(state: BattleState, user: BattleUnit, gap: (square: Tile) => number): Generator<Plan> {
  const id = user.id;
  const walks = [state, ...possibleMoves(state, user)];
  const closest = Math.min(...walks.map(s => gap(find(s, id))));
  for (const s of walks) {
    // Waiting always survives the skill filter, even when no move is legal.
    for (const result of endings(s, id)) yield { result };
    for (const action of actions(s, find(s, id))) {
      const { skill } = action;
      const empty = skill && !skill.channel && !changedBoard(s, action.result);
      if (empty && !movesCaster(skill, user)) continue;
      const finishes = [action.result];
      if (s === state && !action.result.outcome) {
        finishes.push(...possibleMoves(action.result, find(action.result, id)));
      }
      for (const finish of finishes) {
        if (empty && gap(find(finish, id)) >= closest) continue;
        for (const result of endings(finish, id)) yield { skill, result };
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
  for (const { result, skill } of turns(state, user, gap)) {
    const end = find(result, user.id);
    const effect = skill?.effect;
    const payment = skill && spellPayment(state, user, skill);
    const cost = payment?.cost ?? (effect && "cost" in effect ? Math.ceil(user.maxHp * effect.cost)
      : skill ? strikeCost(skill, user) : 0);
    const actual = changes(state, result, payment?.owner.id ?? user.id, cost, effect?.type, beat.setup);
    const projected = skill?.channel && end.channel && releasePreview(result, end);
    if (skill?.channel && (!projected || !changedBoard(result, projected.result))) continue;
    const future = projected && changes(result, projected.result, user.id, 0, effect?.type);
    const helpsPlayerMore = effect?.type === "prayer" && (future?.score ?? 0) < 0;
    const damage = actual.damage + (future?.damage ?? 0);
    let score = actual.score + (future?.score ?? 0) * weights.countdown;
    if (skill) score += (weights.setup[skill.id] ?? 0) * beat.setup;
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
  const options = committedPlans(state, user, legal);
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
