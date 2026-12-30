import { useEffect, useState } from "react";
import { isInBattle, type BattleState } from "../src/engine/core/battleState";
import type { PlaybackControl } from "../src/engine/scene/playback";
import type { BattleTalk } from "../src/story/lineupBattle";

// One batch per action. Consume even moments whose speakers are unavailable.
export function moments(talk: BattleTalk, state: BattleState, seen: string[]) {
  const who = (id: string) => state.units.find(u => u.id === id);
  const entries = new Map<string, BattleTalk["start"]>();
  if (!seen.includes("start")) entries.set("start", talk.start);
  talk.during.forEach(({ when, lines }, i) => {
    if (seen.includes(String(i))) return;
    if ("turn" in when) {
      if (state.turn === when.turn) entries.set(String(i), lines);
      return;
    }
    const u = who("hurt" in when ? when.hurt : when.down);
    if (!u || u.fled) return;
    if ("hurt" in when ? isInBattle(u) && u.hp * 2 <= u.maxHp : u.downed || u.defeated || u.saved) {
      entries.set(String(i), lines);
    }
  });
  if (state.outcome && !seen.includes("end")) entries.set("end", state.outcome === "victory" ? talk.win : talk.loss);
  const lines = [...entries.values()].flat().filter(line => {
    const speaker = who(line.speaker);
    return speaker && isInBattle(speaker);
  });
  return { keys: [...entries.keys()], lines };
}

export function useBattleTalk(state: BattleState | null, talk: BattleTalk | undefined, playback: PlaybackControl | null) {
  const [seen, setSeen] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);
  const [ready, setReady] = useState<BattleState>();
  const batch = talk && state && moments(talk, state, seen);
  const active = !!batch?.lines.length;
  const empty = !active && batch?.keys.length ? batch.keys : null;
  useEffect(() => {
    if (empty) setSeen([...seen, ...empty]);
    if (!state || !playback || !active) return;
    let live = true;
    playback.done.then(() => { if (live) setReady(state); });
    return () => { live = false; };
  }, [state, playback, active, seen]);
  function skip() {
    if (batch) setSeen([...seen, ...batch.keys]);
    setOffset(0);
  }
  const more = !!batch && offset + 1 < batch.lines.length;
  return { active, line: ready === state ? batch?.lines[offset] : undefined,
    skip, next: more ? () => setOffset(offset + 1) : skip };
}
