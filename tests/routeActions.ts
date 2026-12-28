import { attackUnit } from "../src/engine/core/combat";
import { moveUnit } from "../src/engine/core/movement";
import { previewArea } from "../src/engine/core/area";
import { waitUnit, type BattleState } from "../src/engine/core/battleState";
import { raiseShield } from "../src/engine/core/shield";
import { useSkill } from "../src/engine/core/skills";

// Shared plays for the supporting cast in the seeded victories.
export function extraPlay(state: BattleState, id: string, action: string) {
  const [verb, target, y, x2, y2] = action.split(" ");
  const tile = { column: Number(target), row: Number(y) };
  switch (verb) {
    case "+march": return moveUnit(state, tile.column, tile.row);
    case "+attack": return moveUnit(attackUnit(state, target), Number(y), Number(x2));
    case "+cross": {
      const cast = previewArea(state, id, "flame_cross", tile)!.result;
      return moveUnit(cast, Number(x2), Number(y2));
    }
    case "+walk": return waitUnit(state);
    case "+aegis": return useSkill(state, "aegis", id);
    case "+mend": return useSkill(state, "mend", target);
    case "+hide": return useSkill(state, "stealth", id);
    case "+recover": return useSkill(state, "recovery", id);
    case "+bash": return useSkill(state, "guard_bash", target);
    case "+protect": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "+challenge": return previewArea(state, id, "challenge", state.units.find(u => u.id === id)!)!.result;
    case "+storm": return previewArea(state, id, "archmage_firestorm", state.units.find(u => u.id === target)!, target)!.result;
    case "+spin": return previewArea(state, id, "whirlwind", tile)!.result;
    case "+blink": return previewArea(state, id, "blink_strike", tile, undefined, { column: Number(x2), row: Number(y2) })!.result;
    default: throw new Error("Unknown play " + action);
  }
}
