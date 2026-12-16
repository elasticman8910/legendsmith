import { useEffect, useEffectEvent, useRef } from "react";
import { onBoard, type BattleState } from "../src/engine/core/battleState";
import { GRID } from "../src/engine/core/placeUnits";
import { createBattle, type UnitFocus } from "../src/engine/scene/battle";

type Props = {
  state: BattleState | null;
  focus: UnitFocus;
  onTile: (column: number, row: number) => void;
};

export default function BattleGrid({ state, focus, onTile }: Props) {
  const reportTile = useEffectEvent(onTile);
  const host = useRef<HTMLDivElement>(null);
  const battle = useRef<ReturnType<typeof createBattle> | null>(null);

  useEffect(() => {
    const instance = createBattle(host.current!, (column, row) => reportTile(column, row));
    battle.current = instance;
    return () => {
      battle.current = null;
      instance.game.destroy(true);
    };
  }, []);

  useEffect(() => {
    battle.current?.scene.syncState(state, focus);
  }, [state, focus]);

  const description = state?.units.filter(onBoard).map(unit => `${unit.faction} ${unit.name}${unit.downed ? " down" : ""}`).join(", ");
  return (
    <div className="grid" ref={host} role="img"
      aria-label={`${GRID.columns} by ${GRID.rows} battle grid: ${description || "empty"}`} />
  );
}
