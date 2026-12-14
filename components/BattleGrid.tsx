import { useEffect, useRef } from "react";
import { createBattle } from "../src/engine/scene/battle";

export default function BattleGrid() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const game = createBattle(host.current!);
    return () => game.destroy(true);
  }, []);

  return <div className="grid" ref={host} role="img" aria-label="Empty 10 by 10 battle grid" />;
}
