import type { Area } from "./area";
import { isInBattle, type BattleUnit, type Tile } from "./battleState";
import { reach } from "./elements";
import { GRID } from "./placeUnits";
import type { Rubble } from "./rubble";

type Origin = Tile & Pick<BattleUnit, "weapon" | "dazzled">;

export function lineArea(user: Origin, centre: Tile, area: Extract<Area, { shape: "line" }> | { shape: "smite" },
  units: BattleUnit[], rubble?: Rubble[]) {
  const smite = area.shape === "smite";
  const staff = smite && user.weapon?.attack_type === "magic";
  const dx = centre.column - user.column, dy = centre.row - user.row;
  if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1 || (dx && dy && (!smite || user.dazzled))) return [];
  const size = smite ? (dx && dy ? 1 : 2) : area.size;
  const tiles: Tile[] = [];
  const occupied = (x: number, y: number) => units.some(u => u.column === x && u.row === y && isInBattle(u));
  for (let i = 1; i <= reach(user, size); i++) {
    const column = user.column + i * dx, row = user.row + i * dy;
    if (column < 0 || row < 0 || column >= GRID.columns || row >= GRID.rows) break;
    if (rubble?.some(r => r.column === column && r.row === row)) {
      if (smite && !staff) tiles.push({ column, row });
      break;
    }
    tiles.push({ column, row });
    if (staff && occupied(column, row)) break;
    // Only the main line branches. Insert the caster's left before its right for Conduct.
    if (!smite && area.chain && occupied(column, row)) {
      for (const side of [1, -1]) {
        const x = column + side * dy, y = row - side * dx;
        if (occupied(x, y)) tiles.push({ column: x, row: y });
      }
    }
  }
  return tiles;
}
