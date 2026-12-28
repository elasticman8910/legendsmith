import { previewRubble } from "../src/engine/core/rubbleAttack";
import { previewSummon } from "../src/engine/core/summon";
import { pathPlan } from "../src/engine/core/spellstrike";
import { attackUnit } from "../src/engine/core/combat";
import { canTarget } from "../src/engine/core/status";
import { onBoard, type BattleState, type Tile } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { previewDispel, previewItem, previewSkill } from "../src/engine/core/skills";
import { castingMoves } from "../src/engine/core/actionReach";
import { moveUnit, sameTile } from "../src/engine/core/movement";
import { DOUBLE_TAP_MS, isDoubleTap, type GridTap } from "./gridTap";
import type { ActionFocus } from "../src/engine/scene/battle";
export type { ActionFocus };

export type TargetTap = GridTap & { previewed?: boolean };
type Result = { state: BattleState; focus: ActionFocus | null; previousTap: TargetTap | null };

// Consume the whole pair, even when its first tap only opened the preview.
export function targetGesture(same: boolean, tap: GridTap | null, previous: TargetTap | null) {
  if (same && tap && isDoubleTap(previous, tap, DOUBLE_TAP_MS)) {
    return { confirm: !!previous?.previewed, previousTap: null };
  }
  return { confirm: false, previousTap: tap && { ...tap, previewed: same } };
}

export function attackTap(state: BattleState, kind: "attack" | "shortcut" | "approach",
  previewId: string | null, aimedId: string, tap: GridTap, previous: TargetTap | null) {
  const { confirm, previousTap } = targetGesture(previewId === aimedId, tap, previous);
  return { state: confirm ? attackUnit(state, aimedId) : state,
    focus: confirm ? null : { kind, id: aimedId }, previousTap };
}

export function cancelAction(state: BattleState, focus: ActionFocus): Result {
  const empty = focus.kind === "area"
    ? { kind: focus.kind, actionId: focus.actionId, id: null, centre: null }
    : { kind: focus.kind, actionId: focus.actionId, id: null };
  return { state: focus.beforeMove ?? state, focus: focus.beforeMove ? empty : null, previousTap: null };
}

export function confirmAction(state: BattleState, focus: ActionFocus): Result {
  const idle = { state, focus, previousTap: null };
  if (!state.selectedUnitId) return idle;
  if (focus.kind === "area") {
    if (!focus.centre) return idle;
    const preview = previewArea(state, state.selectedUnitId, focus.actionId, focus.centre, focus.follow, focus.landing);
    if (!preview) return idle;
    const standing = preview.skill.channel && preview.skill.effect.type !== "prayer" && (preview.skill.area?.shape !== "charged" || preview.user.weapon?.id === "bow") && !focus.ask && state.units.find(u =>
      !preview.user.blinded && canTarget(preview.user, u) && sameTile(u, focus.centre!));
    if (standing) return { ...idle, focus: { ...focus, ask: standing.id } };
    return { ...idle, state: preview.result, focus: null };
  }
  if (focus.square) {
    const user = state.units.find(u => u.id === state.selectedUnitId)!;
    const skill = user.skills.find(s => s.id === focus.actionId);
    const preview = focus.element ? previewSummon(state, focus.element, focus.square)
      : previewDispel(state, focus.actionId, focus.square) ?? (skill && previewRubble(state, user, focus.square, skill));
    return preview ? { ...idle, state: preview.result, focus: null } : idle;
  }
  const action = focus.kind === "item" ? previewItem : previewSkill;
  const preview = focus.id && action(state, focus.actionId, focus.id);
  return preview ? { ...idle, state: preview.result, focus: null } : idle;
}

export function actionTap(state: BattleState, focus: ActionFocus, tile: Tile & { time?: number },
  previous: TargetTap | null = null): Result {
  const user = state.units.find(u => u.id === state.selectedUnitId);
  if (!user) return { state, focus: null, previousTap: null };
  const { time, ...position } = tile;
  const tap = time === undefined ? null : { ...position, time };
  const target = state.units.find(u => onBoard(u) && sameTile(u, tile));
  const square = focus.kind === "area" ? focus.centre : focus.square;
  const same = square ? sameTile(square, tile) : focus.id === target?.id;
  const { confirm, previousTap } = targetGesture(same, tap, previous);
  if (confirm) return confirmAction(state, focus);
  if (same) return { state, focus, previousTap };

  if (focus.kind === "area" && focus.centre) {
    const skill = user.skills.find(s => s.id === focus.actionId);
    if (skill?.area && skill.range === 0) return { state, focus, previousTap: null };
    if (skill?.area?.shape === "pounce" && target &&
        previewArea(state, user.id, skill.id, focus.centre, target.id)) {
      return { state, focus: { ...focus, follow: target.id }, previousTap };
    }
    if (skill?.area?.shape === "blink" &&
        previewArea(state, user.id, skill.id, focus.centre, undefined, position)) {
      const chosen = { ...focus, landing: position };
      if (tap && focus.landing && sameTile(focus.landing, position) && isDoubleTap(previous, tap, DOUBLE_TAP_MS)) {
        return confirmAction(state, chosen);
      }
      return { state, focus: chosen, previousTap: tap };
    }
    if (skill?.area?.shape === "path" && pathPlan(state, user, skill, focus.centre, position)?.landing) {
      const chosen = { ...focus, landing: position };
      if (tap && focus.landing && sameTile(focus.landing, position) && isDoubleTap(previous, tap, DOUBLE_TAP_MS)) {
        return confirmAction(state, chosen);
      }
      return { state, focus: chosen, previousTap: tap };
    }
  }
  if (focus.kind === "skill" && focus.element) {
    const preview = previewSummon(state, focus.element, position);
    return { state, focus: { ...focus, square: preview ? position : undefined }, previousTap };
  }
  if (focus.kind === "skill" && user.skills.some(s => s.id === focus.actionId && s.effect.type === "dispel")) {
    const preview = previewDispel(state, focus.actionId, position);
    return { state, focus: { ...focus, square: preview?.square }, previousTap };
  }
  const move = castingMoves(state, focus.actionId, focus.kind === "item").find(m => sameTile(m.target, tile));
  if (move) {
    focus = { ...focus, beforeMove: state };
    state = moveUnit(state, move.from.column, move.from.row);
  }
  if (focus.kind === "area") {
    const valid = previewArea(state, user.id, focus.actionId, position);
    const right = !valid && user.challenged && user.skills.some(s => s.id === focus.actionId && s.area?.shape === "rush") &&
      previewArea(state, user.id, focus.actionId, position, "right");
    return { state, focus: { ...focus, centre: valid || right ? position : null, follow: right ? "right" : undefined, landing: undefined, ask: undefined }, previousTap };
  }
  const skill = focus.kind === "skill" && user.skills.find(s => s.id === focus.actionId);
  const caster = move ? state.units.find(u => u.id === user.id)! : user;
  if (skill && previewRubble(state, caster, position, skill)) {
    return { state, focus: { ...focus, id: null, square: position }, previousTap };
  }
  if (focus.square) focus = { ...focus, square: undefined };
  const effect = focus.kind === "skill" && user.skills.find(s => s.id === focus.actionId)?.effect.type;
  if (effect === "sacrifice" || effect === "ice_illusion" || effect === "fortify" || effect === "recovery" || effect === "stealth") return { state, focus, previousTap: null };
  const action = focus.kind === "item" ? previewItem : previewSkill;
  const preview = target && action(state, focus.actionId, target.id);
  return { state, focus: { ...focus, id: preview ? target.id : null }, previousTap };
}
