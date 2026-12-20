import { useEffect, useState } from "react";
import { loadReach, saveReach } from "../src/story/storage";
import type { BattleState } from "../src/engine/core/battleState";

export function useReach() {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => setEnabled(loadReach()), []);
  return { enabled, toggle() {
    setEnabled(!enabled);
    saveReach(!enabled);
  } };
}

export function showReach(enabled: boolean, state: BattleState | null, targeting: boolean) {
  return enabled && state?.phase === "ally" && !state.outcome && !targeting;
}

export function ReachButton({ enabled, toggle }: ReturnType<typeof useReach>) {
  return <button className="reach" aria-pressed={enabled} onClick={toggle}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
    Reach
  </button>;
}
