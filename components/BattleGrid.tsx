import { useEffect, useRef } from "react";
import { createBattle, type DrawUnit } from "../src/engine/scene/battle";

export default function BattleGrid({ units }: { units: DrawUnit[] }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const game = createBattle(host.current!, units);
    return () => game.destroy(true);
  }, [units]);

  const description = units.map(unit => `${unit.faction} ${unit.name}`).join(", ");
  return (
    <div className="grid" ref={host} role="img"
      aria-label={`10 by 10 battle grid: ${description || "empty"}`} />
  );
}
