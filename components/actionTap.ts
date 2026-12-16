import { onBoard, type BattleState, type Tile } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { previewItem, previewSkill } from "../src/engine/core/skills";

export type ActionFocus =
  | { kind: "area"; actionId: string; centre: Tile | null; id: null }
  | { kind: "skill" | "item"; actionId: string; id: string | null };

// Target taps never participate in the timed move/wait gesture.
export function actionTap(state: BattleState, focus: ActionFocus, tile: Tile) {
  const user = state.selectedUnitId;
  if (!user) return { state, focus: null, previousTap: null };
  if (focus.kind === "area") {
    const preview = previewArea(state, user, focus.actionId, tile);
    const same = focus.centre?.column === tile.column && focus.centre.row === tile.row;
    if (preview && same && !preview.friendly) {
      return { state: preview.result, focus: null, previousTap: null };
    }
    return { state, focus: { ...focus, centre: preview ? tile : null }, previousTap: null };
  }

  const target = state.units.find(u => onBoard(u) &&
    u.column === tile.column && u.row === tile.row);
  const action = focus.kind === "item" ? previewItem : previewSkill;
  const preview = target && action(state, focus.actionId, target.id);
  if (preview && focus.id === target.id) {
    return { state: preview.result, focus: null, previousTap: null };
  }
  return { state, focus: { ...focus, id: preview ? target.id : null }, previousTap: null };
}
