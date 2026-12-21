import { useLayoutEffect, useMemo, useRef, type PointerEvent } from "react";
import { onBoard, type Tile, type BattleState } from "../src/engine/core/battleState";
import { enemyReach } from "../src/engine/core/enemyReach";
import { reachableTiles } from "../src/engine/core/movement";
import { GRID } from "../src/engine/core/placeUnits";
import { createBattle, type UnitFocus } from "../src/engine/scene/battle";
import { releasePress, trackPress, type GridPress } from "../src/engine/scene/gridPointer";
import { squareBounds, screenToSquare } from "../src/engine/scene/projection";
import type { PlaybackControl } from "../src/engine/scene/playback";
import { readMotion } from "../src/story/storage";

type Props = {
  ready?: (playback: PlaybackControl) => void;
  onSkip?: () => void;
  completesMove?: (tile: Tile, time: number) => boolean;
  reach?: boolean;
  state: BattleState | null;
  focus: UnitFocus;
  onTile: (column: number, row: number, time: number) => void;
  onDrag?: (next: BattleState) => void;
};

function tileAt(grid: HTMLElement, pointer: { clientX: number; clientY: number }) {
  return screenToSquare(grid.getBoundingClientRect(), pointer);
}

export default function BattleGrid({ state, focus, onTile, onDrag, reach, ready, onSkip, completesMove }: Props) {
  const danger = useMemo(() => state && reach ? enemyReach(state) : [], [state, reach]);
  const host = useRef<HTMLDivElement>(null);
  const battle = useRef<ReturnType<typeof createBattle> | null>(null);
  const press = useRef<GridPress | null>(null);
  const dragged = useRef<Tile[] | null>(null);
  const selected = state?.units.find(u => u.id === state.selectedUnitId);
  const canDrag = !!onDrag;
  const mover = canDrag && state?.phase === "ally" && selected && reachableTiles(state, selected.id).length
    ? selected : undefined;

  useLayoutEffect(() => {
    const instance = createBattle(host.current!, readMotion(), ready);
    battle.current = instance;
    return () => {
      instance.scene.motion?.skip();
      battle.current = null;
      instance.game.destroy(true);
    };
  }, [ready]);

  useLayoutEffect(() => {
    press.current = null;
    battle.current?.scene.syncState(state, focus, null, danger, dragged.current);
    dragged.current = null;
  }, [state, focus, canDrag, danger]);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!state || !e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const origin = tileAt(e.currentTarget, e);
    // A second tap on the destination belongs to the move gesture already in progress.
    const continuing = completesMove?.(origin, e.timeStamp);
    const skipped = battle.current?.scene.motion?.skip() && !continuing;
    if (skipped) onSkip?.();
    const own = mover?.column === origin.column && mover.row === origin.row;
    press.current = { skipped, origin, time: e.timeStamp, mover: own ? mover : undefined, route: null };
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    if (!state || !press.current || !e.isPrimary) return;
    const before = press.current;
    const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const point of [...samples, e]) {
      press.current = trackPress(state, press.current, tileAt(e.currentTarget, point));
    }
    if (!before.skipped && before.mover && press.current !== before) {
      battle.current?.scene.syncState(state, focus, press.current.route);
    }
  }

  function finish(e: PointerEvent<HTMLDivElement>, cancelled = false) {
    if (!state || !press.current || !e.isPrimary) return;
    const current = press.current;
    press.current = null;
    const result = releasePress(state, current, cancelled ? null : tileAt(e.currentTarget, e));
    if (result.tap) return onTile(result.tap.column, result.tap.row, current.time);
    if (current.mover) {
      battle.current?.scene.syncState(state, focus);
      if (result.state !== state) dragged.current = current.route;
      onDrag?.(result.state);
    }
  }

  const description = state?.units.filter(onBoard).map(unit => `${unit.faction} ${unit.name}${unit.downed ? " down" : ""}`).join(", ");
  return (
    <div className="grid" ref={host} role="img"
      onPointerDown={start} onPointerMove={move} onPointerUp={e => finish(e)}
      onPointerCancel={e => finish(e, true)} onLostPointerCapture={e => finish(e, true)}
      aria-label={`${GRID.columns} by ${GRID.rows} battle grid: ${description || "empty"}`}>
      {mover && <span className="drag-origin" aria-hidden="true" style={squareBounds(mover)} />}
    </div>
  );
}
