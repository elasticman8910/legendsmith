import { challengedBy } from "./circleEffects";
import { hasHide, revealHidden } from "./beasts";
import { afterAction, onFoot } from "./riding";
import { healHp, inflictBleed, rends } from "./bleed";
import { splitHits, settleLinks } from "./lifelink";
import { strikeCost } from "./hybridStrikes";
import { blockedShot, rubbleAt, damageRubble } from "./rubble";
import { blocksStatus } from "./statusEffects";
import { hasStance } from "./shield";
import { canChooseRune } from "./runes";
import { applyConduct, conduct, reach } from "./elements";
import { credit } from "./paladin";
import { holdsFast, markAttacker, primeEdge, withoutGuard } from "./treeCombat";
import { normalForm, ownerOf } from "./creatures";
import { atIllusion, breakIllusions, isTrickster } from "./ice";
import { inAttackRange, inLine, lineTiles } from "./thrust";
import { finishUnitTurn } from "./channel";
import { faceToward } from "./facing";
import { distance, shotPath, hitResult, extras, orderedImpacts, type Impact } from "./impact";
export { distance, shotPath, hitResult, skillImpact, effectiveDefense, effectiveResistance, secondHitStrength, rearBonus } from "./impact";
import { canTarget, silence, clearOnFall } from "./status";
import type { Item } from "../../translate/itemRegistry";
import type { Skill } from "../../translate/skillRegistry";
import { GRID } from "./placeUnits";
import { onBoard, resolveBattle } from "./resolution";
import { reachableTiles } from "./reachability";
import { isInBattle, waitUnit } from "./battleState";
import type { AttackEvent, BattleState, BattleUnit, Tile } from "./battleState";

function hitUnit(state: BattleState, attacker: BattleUnit, aimed: BattleUnit) {
  if (!state.rules.line_of_sight || distance(attacker, aimed) === 1) return aimed;
  for (const tile of shotPath(attacker, aimed)) {
    const blocker = state.units.find(unit =>
      isInBattle(unit) && !unit.stealth?.hidden && unit.column === tile.column && unit.row === tile.row
    );
    if (blocker) return blocker;
  }
  return aimed;
}

export function attackOptions(state: BattleState, unitId: string, range?: number, harmfulSpell = false) {
  const attacker = state.units.find(unit => unit.id === unitId);
  if (state.outcome || !attacker || !isInBattle(attacker)) return [];
  if (range === undefined && attacker.recklessAgain) return [];
  if ((!harmfulSpell && attacker.blinded) || attacker.chill === 3 || attacker.channel || attacker.hasAttacked || attacker.hasActed || attacker.faction !== state.phase) return [];

  const line = range === undefined && attacker.weapon?.pattern === "line";
  const options: { aimed: BattleUnit; hit: BattleUnit }[] = [];
  for (const aimed of state.units) {
    if (aimed === attacker || !canTarget(attacker, aimed) || distance(attacker, aimed) > reach(attacker, range ?? attacker.stats.range)) continue;
    if (blockedShot(state, attacker, aimed)) continue;
    if (!state.rules.friendly_fire && aimed.faction === attacker.faction) continue;
    if (line && (aimed.stealth?.hidden || !inAttackRange(attacker, attacker, aimed))) continue;
    const hit = line ? aimed : hitUnit(state, attacker, aimed);
    if (!state.rules.friendly_fire && hit.faction === attacker.faction) continue;
    const guardian = challengedBy(attacker);
    if (!harmfulSpell && guardian && (aimed.id !== guardian || hit.id !== guardian)) continue;
    options.push({ aimed, hit });
  }
  return options;
}

export function attackTargets(state: BattleState, unitId: string): BattleUnit[] {
  const hits = new Set(attackOptions(state, unitId).map(option => option.hit));
  return state.units.filter(unit => unit.faction !== state.phase && hits.has(unit));
}

// Illusions are empty targets, never interceptors or substitute battle units.
export function canStrikeIllusion(state: BattleState, user: BattleUnit, tile: Tile) {
  return !challengedBy(user) && !user.recklessAgain && !state.outcome && user.faction === state.phase && isInBattle(user) && !user.hasActed &&
    !user.blinded && !user.hasAttacked && !user.channel && user.chill !== 3 && inAttackRange(user, user, tile) && !blockedShot(state,user,tile) &&
    state.units.some(owner => owner.faction !== user.faction && atIllusion(owner, tile)) &&
    !state.units.some(u => onBoard(u) && distance(u, tile) === 0) &&
    (user.weapon?.pattern === "line" || !state.rules.line_of_sight ||
      !shotPath(user, tile).some(t => state.units.some(u => u.id !== user.id && isInBattle(u) &&
        !u.stealth?.hidden && distance(u, t) === 0)));
}

export function strikeIllusion(state: BattleState, userId: string, tile: Tile) {
  const user = state.units.find(u => u.id === userId);
  if (!user || !canStrikeIllusion(state, user, tile)) return state;
  return spendAction(breakIllusions(state, [tile]), userId, tile);
}

export function attackUnit(state: BattleState, aimedId: string): BattleState {
  if (!state.selectedUnitId) return state;
  return attackUnitById(state, state.selectedUnitId, aimedId);
}

export function attackSource(state: BattleState, unit: BattleUnit) {
  if (!unit.creature?.element) return unit;
  return { ...unit, stats: { ...unit.stats, magic: ownerOf(state, unit)!.stats.magic } };
}

export function previewAttack(state: BattleState, attackerId: string, aimedId: string) {
  const attacker = state.units.find(unit => unit.id === attackerId);
  if (!attacker) return null;
  const option = attackOptions(state, attackerId).find(({ aimed }) => aimed.id === aimedId);
  if (!option) return null;
  const hits = attacker.weapon?.pattern === "line"
    ? orderedImpacts(attacker, inLine(state, attacker, option.aimed),
        (source, target) => hitResult(source, target, state.rules.second_hit, target, 0, undefined, state))
    : [hitResult(attackSource(state, attacker), option.hit, state.rules.second_hit, option.aimed, 0, undefined, state)];
  splitHits(state, attacker, hits);
  if (rends(attacker)) {
    for (const hit of hits) if (hit.damage) inflictBleed(hit, hit.secondDamage ? 2 : 1);
  }
  conduct(state, hits, attacker, (attacker.creature ?? attacker.form)?.element === "lightning" || attacker.imbue === "lightning");
  const primary = hits.find(h => h.hit === option.hit)!;
  return { ...primary, ...(hits.length > 1 && { hits }), friendly: hits.some(h => h.friendly) };
}

export function attackUnitById(state: BattleState, attackerId: string, aimedId: string): BattleState {
  const preview = previewAttack(state, attackerId, aimedId);
  if (!preview) return state;
  const user = state.units.find(u => u.id === attackerId)!;
  if (user.weapon?.pattern === "line") {
    const tiles = lineTiles(user, state.units.find(u => u.id === aimedId)!, state);
    state = damageRubble(breakIllusions(state, tiles), user, tiles);
  }
  if (!preview.hits) return dealDamage(state, attackerId, aimedId, preview);

  // Keep ordinary attack events in impact order, but spend and resolve only once.
  let next = state;
  for (const second of [false, true]) {
    for (const result of preview.hits) {
      const damage = second ? result.secondDamage : result.damage;
      if (damage === undefined) continue;
      const hit = next.units.find(u => u.id === result.hit.id)!;
      const extra = second ? {} : extras(result);
      if (result.shared) {
        const { id, name } = result.shared;
        extra.shared = { id, name, damage: second ? result.shared.second ?? 0 : result.shared.damage };
      }
      const remaining = hit.hp - damage - (extra.addedDamage ?? 0);
      const held = holdsFast(hit, remaining);
      if (!held) delete extra.holdFast;
      else extra.holdFast = true;
      const targetHpAfter = held ? 1 : Math.max(0, remaining);
      next = applyHit(next, attackerId, hit.id, { ...extra, prevented: second ? undefined : result.prevented, hit, damage, friendly: result.friendly,
        defeats: !targetHpAfter, targetHpAfter });
    }
  }
  return spendAction(next, attackerId, preview.hit);
}

// Keep the counted log shape stable for existing replays.
export function fallEvent(before: BattleUnit, after: BattleUnit) {
  if (after.downed && after.downCount === undefined) return { downed: true as const };
  return before.downCount !== after.downCount ? { downCount: after.downCount } : {};
}

export function damagedUnit(state: BattleState, hit: BattleUnit, hp: number): BattleUnit {
  if (!hp) hit = onFoot(normalForm(hit));
  const rule = state.rules.defeat_rule;
  const fall = !hit.creature && hp === 0 && (rule === "downed" || rule === "easy");
  if (fall && rule === "easy" && hit.faction === "ally") {
    return { ...hit, hp, fallTurn: state.turn, downCount: undefined, downed: true, defeated: false };
  }
  const downCount = fall ? hit.downCount! - 1 : hit.downCount;
  const downed = fall && downCount! > 0;
  return { ...hit, hp, downCount, downed, ...(downed && { fallTurn: state.turn }), defeated: hp === 0 && !downed };
}

// Consume only a shield that answered this impact. Resolve retaliation before checking goals.
export function struckUnit(state: BattleState, impact: Impact, source: string) {
  const next = damagedUnit(state, impact.hit, impact.targetHpAfter);
  if (impact.immune) return next;
  if (next.hp < impact.hit.hp && next.skills.some(s => s.effect.type === "composure")) next.damagedSinceStart = true;
  if (impact.damage && hasHide(impact.hit)) next.hideSpent = true;
  if (impact.weakened && next.hp) next.weakened = impact.weakened;
  if (impact.bleedHits) next.bleed = (next.bleed ?? 0) + impact.bleedHits;
  if (impact.warded) next.ward = false;
  if (impact.dazzles) next.dazzled ??= 1;
  if (impact.blinds) next.blinded = true;
  if (impact.extendsDazzle) next.dazzled = 2;
  markAttacker(next, source);
  if (impact.holdFast) next.holdFastUsed = true;
  if (impact.melt) { delete next.chill; delete next.shieldChill; }
  if (impact.chillHits) next.chill = Math.min(3, (next.chill ?? 0) + impact.chillHits);
  if (impact.answered) delete next.elementalShield;
  return next;
}

export function afterImpacts(state: BattleState, attackerId: string, impacts: Impact[]) {
  state = settleLinks(applyConduct(state, impacts), impacts, damagedUnit);
  const burn = impacts.reduce((sum, hit) => sum + (hit.burn ?? 0), 0);
  const spent = impacts.some(hit => hit.imbue);
  const chilled = impacts.some(h => h.chilledBack);
  for (const impact of impacts) {
    for (const { source, amount } of impact.prevented ?? []) {
      state = { ...state, units: state.units.map(u => u.id === source ? credit(u, amount) : u) };
    }
  }
  if (!burn && !spent && !chilled) return state;
  const units = state.units.map(unit => {
    if (unit.id !== attackerId) return unit;
    let hp = unit.hp;
    let held = false;
    for (const hit of impacts) {
      hp -= hit.burn ?? 0;
      if (hit.burnHeld) { hp = 1; held = true; }
    }
    const next = burn ? damagedUnit(state, unit, Math.max(0, hp)) : { ...unit };
    if (next.hp < unit.hp && unit.skills.some(s => s.effect.type === "composure")) next.damagedSinceStart = true;
    if (held) next.holdFastUsed = true;
    const ownTurn = state.phase === unit.faction && !unit.hasActed;
    for (const hit of impacts) {
      if (hit.burnMelt) { delete next.chill; delete next.shieldChill; }
      if (hit.wardedBack) next.ward = false;
      if (hit.burnBlinds) next.blinded = true;
      if (hit.backExtendsDazzle) next.dazzled = 2;
      if (hit.chilledBack && (next.chill ?? 0) < 3) {
        next.chill = (next.chill ?? 0) + 1;
        if (ownTurn) next.shieldChill = (next.shieldChill ?? 0) + 1;
      }
      if (hit.dazzledBack) next.dazzled = ownTurn || next.dazzled === 2 ? 2 : 1;
    }
    if (spent) delete next.imbue;
    return next;
  });
  return { ...state, units };
}

export function pushedUnit(state: BattleState, unit: BattleUnit, tile: Tile) {
  const moved = { ...onFoot(unit), ...tile };
  if (isTrickster(moved) && state.units.some(u => u.faction === moved.faction && atIllusion(u, moved))) moved.iced = true;
  return moved;
}

export function pushPlan(state: BattleState, user: Tile, hit: BattleUnit) {
  const column = hit.column + Math.sign(hit.column - user.column);
  const row = hit.row + Math.sign(hit.row - user.row);
  const offBoard = column < 0 || row < 0 || column >= GRID.columns || row >= GRID.rows;
  const blocked = hit.skills.some(s => s.effect.type === "stalwart" || s.effect.type === "thick_skull") || !!hit.shield || offBoard || !!rubbleAt(state,{ column,row }) || state.units.some(u => onBoard(u) && u.column === column && u.row === row);
  return { tile: { column, row }, blocked, offBoard };
}

export function dealDamage(state: BattleState, attackerId: string, aimedId: string,
  preview: ReturnType<typeof hitResult>, skill?: Skill): BattleState {
  const aim = state.units.find(unit => unit.id === aimedId)!;
  if (!preview.shared && !preview.sharedBack) splitHits(state, state.units.find(u => u.id === attackerId)!, [preview]);
  let next = applyHit(state, attackerId, aimedId, preview, skill);
  if (skill?.reckless || skill?.drain) {
    const user = next.units.find(u => u.id === attackerId)!;
    // Damage uses pre-payment HP. A lethal cost cannot cancel the hit.
    const drained = Math.floor((preview.hit.hp - preview.targetHpAfter) * (skill.drain ?? 0));
    const hp = Math.max(0, Math.min(user.maxHp, user.hp + (user.hp ? drained : 0) - strikeCost(skill, user)));
    const paid = !hp && user.hp ? damagedUnit(next, user, 0) : healHp(user, hp);
    const again = skill.reckless && !user.recklessAgain && hp && preview.defeats;
    const updated: BattleUnit = again ? { ...paid, recklessAgain: true, hasMoved: false, movedFrom: null,
      facing: faceToward(user, aim), facingBeforeMove: undefined, recovery: undefined } : { ...paid, recklessAgain: undefined };
    next = clearOnFall({ ...next, units: next.units.map(u => u === user ? updated : u), undoableUnitId: null });
    if (again) return resolveBattle(next);
  }
  const acted = spendAction(next, attackerId, aim, skill);
  if (preview.friendly || !preview.defeats) return acted;
  const attacker = acted.units.find(u => u.id === attackerId)!;
  if (!isInBattle(attacker) || attacker.vanished || !attacker.skills.some(s => s.effect.type === "vanish")) return acted;
  const stealth = attacker.skills.find(s => s.effect.type === "stealth")?.effect;
  if (stealth?.type !== "stealth") return acted;
  const units = acted.units.map(u => u !== attacker ? u : { ...u, vanished: true as const,
    stealth: { hidden: true, bonus: stealth.bonus } });
  const event = { type: "assassin_vanish" as const, turn: acted.turn, unitId: attackerId };
  return revealHidden({ ...acted, units, log: [...acted.log, event] });
}

function applyHit(state: BattleState, attackerId: string, aimedId: string,
  preview: ReturnType<typeof hitResult>, skill?: Skill): BattleState {
  const { damage, targetHpAfter, hit } = preview;
  if (hit.ward && !preview.blockedStatus && (skill?.sunder || skill?.pin || skill?.silence)) preview.warded = true;
  let updated = struckUnit(state, preview, attackerId);
  if (skill?.break_guard) updated = withoutGuard(updated);
  if (!preview.warded && skill?.pin && targetHpAfter && !blocksStatus(hit, "pinned")) updated.pinned = true;
  if (preview.pierced) updated.pierced = { cut: preview.pierced, until: state.phase };
  if (!preview.warded && skill?.sunder) updated.sunderedUntil = state.phase;
  const push = skill?.push && targetHpAfter > 0
    ? pushPlan(state, state.units.find(u => u.id === attackerId)!, hit) : null;
  if (push && !push.blocked) {
    updated = pushedUnit(state, updated, push.tile);
  }
  const { defeated } = updated;
  const event: AttackEvent = {
    type: "attack", turn: state.turn, attackerId, targetId: hit.id,
    ...(aimedId === hit.id ? {} : { aimedId }),
    ...(skill && { skill: skill.name }),
    ...(skill?.push && { pushed: !!push && !push.blocked }),
    ...(preview.secondDamage && { secondDamage: preview.secondDamage }),
    ...fallEvent(hit, updated),
    ...extras(preview), damage, targetHpAfter, defeated,
  };
  const units = state.units.map(unit => unit.id !== hit.id ? unit : updated);
  const log = [...state.log, event];
  if (!hit.creature && defeated && state.rules.defeat_rule !== "fainted") {
    log.push({ type: "died", unitId: hit.id, turn: state.turn });
  }
  let damaged = clearOnFall(afterImpacts({ ...state, units, log }, attackerId, [preview]));
  damaged = breakIllusions(damaged, preview.burn ? [hit, state.units.find(u => u.id === attackerId)!] : [hit]);
  if (!preview.warded && skill?.silence) damaged = silence(damaged, attackerId, hit.id);
  return damaged;
}

// Attacks, skills and items share the same action slot, commitment and movement rules.
export function spendAction(state: BattleState, attackerId: string, aim: Tile, action?: Skill | Item, resolve = true): BattleState {
  const attacker = state.units.find(unit => unit.id === attackerId)!;
  // Ordinary strikes have no action object. A damaging skill is an attack
  // even on a miss. Other actions can leave a legal stance for Wait.
  const stanceAfterAction = action && action.effect.type !== "damage" && hasStance(attacker);
  const keepsWait = stanceAfterAction || (action?.effect.type === "elemental_shield"
    ? attacker.skills.some(s => s.end_turn)
    : canChooseRune(attacker) || (action?.effect.type === "fortify" && !action.effect.stat) || action?.effect.type === "aegis");
  const guard = action && "guard" in action && action.guard;
  const frozenSpin = attacker.chill === 3 && action && "area" in action && action.area?.shape === "whirlwind";
  const finished = !keepsWait && (frozenSpin || !!guard || attacker.hasMoved || state.rules.action_order === "move_then_attack");
  const cooldowns = action && "cooldown" in action && action.cooldown !== undefined
    ? { ...attacker.cooldowns, [action.id]: action.cooldown } : attacker.cooldowns;
  const fired = (!action || action.effect.type === "damage") && isInBattle(attacker) &&
    attacker.skills.some(s => s.effect.type === "steady_aim");
  const units = state.units.map(unit => unit === attacker
    ? { ...afterAction(unit, action), ...(stanceAfterAction && { stanceAfterAction: true as const }), ...(fired && { fired: true }), ...primeEdge(unit, action), facing: faceToward(unit, aim, unit.facing), cooldowns, hasAttacked: true, hasActed: finished, movedFrom: null,
      ...(guard && isInBattle(attacker) && { shield: { strike: true as const, fraction: guard, priorFacing: unit.facing } }),
      ...(action && "judgment" in action && action.judgment && { judgment: 0 }),
      ...(unit.recovery && { recovery: undefined }),
      ...(!action && (unit.iced || unit.imbue) && { iced: undefined, imbue: undefined }),
      ...(!action && unit.stealth && { stealth: { ...unit.stealth, bonus: 0 } }) }
    : unit);
  const selectedUnitId = finished ? null : state.selectedUnitId;
  const acted = { ...state, units, selectedUnitId, undoableUnitId: null };
  const result = resolve && (!action || action.effect.type === "damage") ? resolveBattle(acted) : acted;
  if (selectedUnitId && !isInBattle(result.units.find(unit => unit.id === selectedUnitId)!)) {
    return { ...result, selectedUnitId: null };
  }
  if (!keepsWait && attacker.faction === "ally" && !finished && !result.outcome && reachableTiles(result, attackerId).length === 0) {
    return { ...waitUnit(result), undoableUnitId: null };
  }
  return finished ? finishUnitTurn(result, attackerId) : result;
}
