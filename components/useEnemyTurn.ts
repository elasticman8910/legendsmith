import { useEffect } from "react";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import type { PlaybackControl } from "../src/engine/scene/playback";

export function scheduleEnemy(playback: PlaybackControl, act: () => void) {
  let cancelled = false;
  let timer: number | undefined;
  playback.done.then(() => {
    if (cancelled) return;
    // Preserve the old reading pace when there is no motion.
    timer = window.setTimeout(act, playback.scale ? 150 * playback.scale : 500);
  });
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}

export function useEnemyTurn(state: BattleState | null, paused: boolean, update: (state: BattleState) => void,
  playback: PlaybackControl | null) {
  useEffect(() => {
    if (!playback || paused || state?.phase !== "enemy" || state.outcome) return;
    return scheduleEnemy(playback, () => {
      const next = nextEnemyAction(state);
      update(next === state ? endPhase(state) : next);
    });
  }, [state, paused, update, playback]);
}
