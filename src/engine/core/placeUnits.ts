import type { BattleConfig } from "../../translate/battleConfig";

export const GRID = { columns: 10, rows: 10 } as const;

export type Positions = Record<string, { column: number; row: number }>;
type Placement = { ok: true; positions: Positions } | { ok: false; error: string };

export function placeUnits(config: { units: BattleConfig["units"][number][] }, columns: number, rows: number): Placement {
  const allies = config.units.filter(unit => unit.faction === "ally");
  const enemies = config.units.filter(unit => unit.faction === "enemy");

  for (const side of [allies, enemies]) {
    if (side.length > columns * 2) {
      return { ok: false, error: `Too many ${side[0].faction} units. Two rows hold only ${columns * 2}.` };
    }
  }

  // Unit IDs can be any string, including built-in object property names.
  const positions: Positions = Object.create(null);
  function fillRows(units: BattleConfig["units"][number][], firstRow: number, direction: number) {
    for (let start = 0; start < units.length; start += columns) {
      const group = units.slice(start, start + columns);
      const left = Math.floor((columns - group.length) / 2);
      const row = firstRow + direction * (start / columns);
      group.forEach((unit, index) => {
        positions[unit.id] = { column: left + index, row };
      });
    }
  }

  fillRows(allies, rows - 1, -1);
  fillRows(enemies, 0, 1);
  return { ok: true, positions };
}
