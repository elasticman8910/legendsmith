import { listenForHold, speedHold } from "./holdSpeed";
import { BoardControls } from "./BoardControls";
import { BoardCamera } from "../src/engine/scene/camera";
import { canvasPoint, width, type Point } from "../src/engine/scene/projection";
import { useState, useLayoutEffect, useMemo, useRef, type PointerEvent } from "react";
import { onBoard, type Tile, type BattleState } from "../src/engine/core/battleState";
import { enemyReach } from "../src/engine/core/enemyReach";
import { reachableTiles } from "../src/engine/core/movement";
import { GRID } from "../src/engine/core/placeUnits";
import { createBattle, type UnitFocus } from "../src/engine/scene/battle";
import { releasePress, trackPress, type GridPress } from "../src/engine/scene/gridPointer";
import { squareBounds, screenToSquare } from "../src/engine/scene/projection";
import type { Motion, PlaybackControl } from "../src/engine/scene/playback";
import { readMotion } from "../src/story/storage";

type Props = {
  sprites?: boolean;
  diamonds?: boolean;
  cursor?: Tile | null;
  onTurn?: (delta: number) => void;
  ready?: (playback: PlaybackControl) => void;
  motion?: Motion;
  paused?: boolean;
  onSpeed?: (doubled: boolean) => void;
  reach?: boolean;
  state: BattleState | null;
  focus: UnitFocus;
  onTile: (column: number, row: number, time: number) => void;
  onDrag?: (next: BattleState) => void;
};

export default function BattleGrid({ state, focus, onTile, onDrag, reach, ready, motion, paused, onSpeed,
  sprites, diamonds, cursor, onTurn }: Props) {
  const pointers = useRef(new Map<number, Point>());
  const [whole, setWhole] = useState(false);
  const camera = () => battle.current?.scene.controller;
  function tileAt(grid: HTMLElement, pointer: { clientX: number; clientY: number }) {
    return screenToSquare(grid.getBoundingClientRect(), pointer, camera()?.view);
  }
  function redraw() {
    setWhole(!!camera()?.whole);
    battle.current?.scene.refreshView();
  }
  const danger = useMemo(() => state && reach ? enemyReach(state) : [], [state, reach]);
  const host = useRef<HTMLDivElement>(null);
  const battle = useRef<ReturnType<typeof createBattle> | null>(null);
  const enemyTurn = useRef(false);
  const hold = useMemo(() => speedHold(() => {
    const board = battle.current?.scene.motion;
    return !!board?.scale && (board.playing || enemyTurn.current);
  }, doubled => {
    battle.current?.scene.motion?.double(doubled);
    onSpeed?.(doubled);
  }), [onSpeed]);

  useLayoutEffect(() => {
    enemyTurn.current = state?.phase === "enemy" && !state.outcome;
  }, [state]);

  useLayoutEffect(() => {
    if (!paused && onSpeed && motion !== "off") return listenForHold(hold, host.current!);
  }, [hold, paused, onSpeed, motion]);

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
      instance.scene.sprites.dispose();
      instance.scene.motion?.skip();
      battle.current = null;
      instance.game.destroy(true);
    };
  }, [ready]);

  useLayoutEffect(() => {
    const scene = battle.current?.scene;
    const grid = host.current;
    if (!scene || !grid || !diamonds || !state) return;
    const controller = scene.controller = new BoardCamera(state, () => scene.motion?.clock.at() ?? performance.now());
    const frame = grid.parentElement!;
    const resize = () => {
      if (!grid.clientWidth) return;
      controller.resize(frame.clientHeight / grid.clientWidth, grid.clientWidth);
      redraw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    resize();
    return () => {
      observer.disconnect();
      pointers.current.clear();
      scene.controller = undefined;
      scene.cursor = undefined;
      scene.refreshView();
    };
  }, [diamonds, ready, !!state]);

  useLayoutEffect(() => {
    const scene = battle.current?.scene;
    if (!scene || !diamonds) return;
    if (!cursor) scene.cursor = undefined;
    scene.refreshView(cursor ?? undefined);
  }, [cursor?.row, cursor?.column, diamonds, ready]);

  useLayoutEffect(() => {
    press.current = null;
    battle.current?.scene.sprites.sync(!!sprites && !!diamonds, state);
    if (motion && battle.current) battle.current.scene.mode = motion;
    battle.current?.scene.syncState(state, focus, null, danger, dragged.current);
    dragged.current = null;
  }, [state, focus, canDrag, danger, motion, diamonds, sprites, ready]);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!state || (!e.isPrimary && !diamonds) || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const playing = onSpeed && !paused && e.isPrimary && hold.start(e.pointerId);
    if (diamonds) {
      // A stationary speed hold lets the camera follow the action until a slide begins.
      if (!playing) camera()?.hold(true);
      pointers.current.set(e.pointerId, canvasPoint(e.currentTarget.getBoundingClientRect(), e));
      if (pointers.current.size > 1) {
        press.current = null;
        battle.current?.scene.syncState(state, focus);
        return;
      }
    }
    const origin = tileAt(e.currentTarget, e);
    const outside = origin.column < 0 || origin.column >= GRID.columns || origin.row < 0 || origin.row >= GRID.rows;
    const skipped = playing || (diamonds && outside);
    const own = mover?.column === origin.column && mover.row === origin.row;
    press.current = { skipped, origin, time: e.timeStamp, mover: own && !skipped ? mover : undefined, route: null };
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const old = pointers.current.get(e.pointerId);
    const control = camera();
    if (control && old && !press.current?.mover) {
      const box = e.currentTarget.getBoundingClientRect();
      const next = canvasPoint(box, e);
      const other = [...pointers.current.values()].find(p => p !== old);
      const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
      if (!other && press.current && distance(old, next) < 4 * width / box.width) return;
      press.current = null;
      control.hold(true);
      const mid = (a: Point) => other ? { x: (other.x + a.x)/2, y: (other.y + a.y)/2 } : a;
      control.slide(mid(old), mid(next), other ? distance(next, other) / Math.max(1, distance(old, other)) : 1);
      pointers.current.set(e.pointerId, next);
      redraw();
      return;
    }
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
    hold.release(e.pointerId);
    if (pointers.current.delete(e.pointerId) && !pointers.current.size) {
      camera()?.hold(false);
      redraw();
    }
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
    <>
    <div className="grid" ref={host} role="img"
      onPointerDown={start} onPointerMove={move} onPointerUp={e => finish(e)}
      onPointerCancel={e => finish(e, true)} onLostPointerCapture={e => finish(e, true)}
      aria-label={`${GRID.columns} by ${GRID.rows} battle grid: ${description || "empty"}`}>
      {!diamonds && mover && <span className="drag-origin" aria-hidden="true" style={squareBounds(mover)} />}
    </div>
    {diamonds && <BoardControls whole={whole} zoom={() => {
      const control = camera();
      control?.toggle();
      const target = state?.units.find(u => u.id === focus?.id) ?? selected;
      if (cursor || target) control?.follow([cursor ?? target!]);
      redraw();
    }} turn={delta => {
      camera()?.rotate(delta, cursor ?? state?.units.find(u => u.id === focus?.id) ?? selected);
      onTurn?.(delta);
      redraw();
    }} />}
    </>
  );
}
