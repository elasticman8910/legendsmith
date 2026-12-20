import { canTarget } from "../src/engine/core/status";
import { onBoard, type BattleState, type Tile } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { previewItem, previewSkill } from "../src/engine/core/skills";

import type { ActionFocus } from "../src/engine/scene/battle";
export type { ActionFocus };

// Target taps never participate in the timed move/wait gesture.
export function actionTap(state: BattleState, focus: ActionFocus, tile: Tile) {
  const user = state.selectedUnitId;
  if (!user) return { state, focus: null, previousTap: null };
  if (focus.kind === "area") {
    const preview = previewArea(state, user, focus.actionId, tile);
    const same = focus.centre?.column === tile.column && focus.centre.row === tile.row;
    const standing = preview?.skill.channel && state.units.find(u =>
      canTarget(preview.user, u) && u.column === tile.column && u.row === tile.row);
    if (standing) {
      return { state, focus: { ...focus, centre: tile, ask: standing.id, follow: undefined }, previousTap: null };
    }
    if (preview && same && !preview.friendly && (preview.skill.channel || preview.hits.length)) {
      return { state: preview.result, focus: null, previousTap: null };
    }
    return { state, focus: { ...focus, follow: undefined, ask: undefined, centre: preview ? tile : null }, previousTap: null };
  }

  const target = state.units.find(u => onBoard(u) &&
    u.column === tile.column && u.row === tile.row);
  const effect = focus.kind === "skill" && state.units.find(u => u.id === user)?.skills
    .find(s => s.id === focus.actionId)?.effect.type;
  if ((effect === "recovery" || effect === "stealth") && target?.id !== user) {
    return { state, focus, previousTap: null };
  }
  const action = focus.kind === "item" ? previewItem : previewSkill;
  const preview = target && action(state, focus.actionId, target.id);
  if (preview && focus.id === target.id) {
    return { state: preview.result, focus: null, previousTap: null };
  }
  return { state, focus: { ...focus, id: preview ? target.id : null }, previousTap: null };
}
