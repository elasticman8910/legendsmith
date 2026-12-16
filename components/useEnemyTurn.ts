import { useEffect, useState } from "react";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { endPhase, type BattleState, type CastEvent } from "../src/engine/core/battleState";

export function useEnemyTurn(state: BattleState | null, paused: boolean, update: (state: BattleState) => void) {
  const [flash, setFlash] = useState<CastEvent | null>(null);
  useEffect(() => {
    if (paused || state?.phase !== "enemy" || state.outcome) return;
    let timer = window.setTimeout(() => {
      const next = nextEnemyAction(state);
      const cast = next.log[state.log.length];
      if (cast?.type === "cast" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setFlash(cast);
        timer = window.setTimeout(() => {
          setFlash(null);
          update(next);
        }, 320);
      } else update(next === state ? endPhase(state) : next);
    }, 500);
    return () => {
      window.clearTimeout(timer);
      setFlash(null);
    };
  }, [state, paused, update]);
  return flash;
}
