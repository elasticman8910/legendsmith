import { useEffect, useRef, useState } from "react";
import { isInBattle, type BattleState, type Tile } from "../src/engine/core/battleState";
import { GRID } from "../src/engine/core/placeUnits";
import { boardDirection, squareBounds } from "../src/engine/scene/projection";

const directions = ["Left", "Up", "Down", "Right"] as const;
type Direction = typeof directions[number];
const rotation = { Left: -90, Up: 0, Down: 180, Right: 90 };

export function startSquare(state: BattleState): Tile {
  const allies = state.units.filter(u => u.faction === "ally" && isInBattle(u));
  const unit = allies.find(u => u.id === state.selectedUnitId) ?? allies.find(u => !u.hasActed) ?? allies[0];
  return unit ? { column: unit.column, row: unit.row } : { column: 0, row: 0 };
}

export function step({ column, row }: Tile, direction: Direction): Tile {
  if (direction === "Left" && column > 0) column--;
  if (direction === "Right" && column < GRID.columns - 1) column++;
  if (direction === "Up" && row > 0) row--;
  if (direction === "Down" && row < GRID.rows - 1) row++;
  return { column, row };
}

export function useCursor(state: BattleState | null, enabled: boolean) {
  const [position, point] = useState<Tile | null>(null);
  useEffect(() => {
    if (!enabled) point(null);
  }, [enabled]);
  const cursor = enabled && state ? position ?? startSquare(state) : null;
  return { cursor, point };
}

export function Cursor({ tile }: { tile: Tile }) {
  return <svg className="pad-cursor" aria-hidden="true" style={squareBounds(tile)} viewBox="0 0 40 40">
    <path d="M13 2H2V13 M27 2H38V13 M2 27V38H13 M38 27V38H27" />
  </svg>;
}

type PadProps = {
  turn?: number;
  diamonds?: boolean;
  cursor: Tile;
  point: (tile: Tile) => void;
  select: (time: number) => void;
  paused: boolean;
};

export function DirectionPad({ turn = 0, diamonds, cursor, point, select, paused }: PadProps) {
  const button = useRef<HTMLButtonElement>(null);
  const pressedAt = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  // Repeat always steps from the latest square, including after a board tap.
  const move = (direction: Direction) => point(step(cursor, diamonds ? boardDirection(direction, turn) : direction));
  const repeat = useRef(move);
  useEffect(() => { repeat.current = move; });
  function stop() {
    window.clearTimeout(timer.current);
  }
  function hold(direction: Direction) {
    stop();
    move(direction);
    function again() {
      repeat.current(direction);
      timer.current = window.setTimeout(again, 100);
    }
    timer.current = window.setTimeout(again, 350);
  }

  useEffect(() => {
    if (paused) return;
    window.addEventListener("blur", stop);
    return () => {
      stop();
      window.removeEventListener("blur", stop);
    };
  }, [paused]);

  useEffect(() => {
    if (paused) return;
    function key(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
      const direction = directions.find(d => event.key === "Arrow" + d);
      if (direction) {
        event.preventDefault();
        button.current?.focus({ preventScroll: true });
        move(direction);
      } else if (event.key === "Enter" || event.key === " ") {
        // Leave normal keyboard activation intact for other focused controls.
        if (event.target instanceof Element && event.target !== button.current &&
            event.target.closest("button, a, summary")) return;
        event.preventDefault();
        if (!event.repeat) select(event.timeStamp);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return <div className="direction-pad" role="group" aria-label="Direction pad">
    {directions.map(direction => <button key={direction} aria-label={direction}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        hold(direction);
      }}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
      onClick={event => { if (!event.detail) move(direction); }}>
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path transform={`rotate(${rotation[direction]} 12 12)`}
          d="M12 21V3M4 11L12 3L20 11" />
      </svg>
    </button>)}
    <button ref={button}
      onPointerDown={event => { pressedAt.current = event.timeStamp; }}
      onPointerCancel={() => { pressedAt.current = null; }}
      onClick={event => {
        // Pair taps by press time, just like the board, even for a longer second press.
        select(event.detail && pressedAt.current !== null ? pressedAt.current : event.timeStamp);
        pressedAt.current = null;
      }}
      aria-description={`Column ${cursor.column + 1}, row ${cursor.row + 1}`}>{diamonds ? <span>Select</span> : "Select"}</button>
  </div>;
}
