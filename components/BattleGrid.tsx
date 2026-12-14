import { useEffect, useRef } from "react";
import { isInBattle, type BattleState } from "../src/engine/core/battleState";
import { GRID } from "../src/engine/core/placeUnits";
import { createBattle } from "../src/engine/scene/battle";

type Props = {
  state: BattleState | null;
  onTile: (column: number, row: number) => void;
};

export default function BattleGrid({ state, onTile }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const battle = useRef<ReturnType<typeof createBattle> | null>(null);

  useEffect(() => {
    const instance = createBattle(host.current!, onTile);
    battle.current = instance;
    return () => {
      battle.current = null;
      instance.game.destroy(true);
    };
  }, [onTile]);

  useEffect(() => {
    battle.current?.scene.syncState(state);
  }, [state]);

  const description = state?.units.filter(isInBattle).map(unit => `${unit.faction} ${unit.name}`).join(", ");
  return (
    <div className="grid" ref={host} role="img"
      aria-label={`${GRID.columns} by ${GRID.rows} battle grid: ${description || "empty"}`} />
  );
}
