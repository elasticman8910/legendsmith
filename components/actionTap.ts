import { canTarget } from "../src/engine/core/status";
import { onBoard, type BattleState, type Tile } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { previewItem, previewSkill } from "../src/engine/core/skills";
import { castingMoves } from "../src/engine/core/actionReach";
import { moveUnit, sameTile } from "../src/engine/core/movement";
import { DOUBLE_TAP_MS, isDoubleTap, type GridTap } from "./gridTap";
import type { ActionFocus } from "../src/engine/scene/battle";
export type { ActionFocus };

export type TargetTap = GridTap & { previewed?: boolean };
type Result = { state: BattleState; focus: ActionFocus | null; previousTap: TargetTap | null };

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
    const preview = previewArea(state, state.selectedUnitId, focus.actionId, focus.centre, focus.follow);
    if (!preview) return idle;
    const standing = preview.skill.channel && !focus.ask && state.units.find(u =>
      canTarget(preview.user, u) && sameTile(u, focus.centre!));
    if (standing) return { ...idle, focus: { ...focus, ask: standing.id } };
    return { ...idle, state: preview.result, focus: null };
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
  const same = focus.kind === "area" ? !!focus.centre && sameTile(focus.centre, tile) : focus.id === target?.id;
  // Consume pairs, including the pair that first opened or changed the preview.
  if (same && tap && isDoubleTap(previous, tap, DOUBLE_TAP_MS)) {
    return previous?.previewed ? confirmAction(state, focus) : { state, focus, previousTap: null };
  }
  const previousTap = tap && { ...tap, previewed: same };
  if (same) return { state, focus, previousTap };

  const move = castingMoves(state, focus.actionId, focus.kind === "item").find(m => sameTile(m.target, tile));
  if (move) {
    focus = { ...focus, beforeMove: state };
    state = moveUnit(state, move.from.column, move.from.row);
  }
  if (focus.kind === "area") {
    const valid = previewArea(state, user.id, focus.actionId, position);
    return { state, focus: { ...focus, centre: valid ? position : null, ask: undefined }, previousTap };
  }
  const effect = focus.kind === "skill" && user.skills.find(s => s.id === focus.actionId)?.effect.type;
  if (effect === "recovery" || effect === "stealth") return { state, focus, previousTap: null };
  const action = focus.kind === "item" ? previewItem : previewSkill;
  const preview = target && action(state, focus.actionId, target.id);
  return { state, focus: { ...focus, id: preview ? target.id : null }, previousTap };
}
