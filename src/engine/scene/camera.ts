import { onBoard, type BattleState, type Tile } from "../core/battleState";
import {
  centre, closeWidth, height, pin, project, unproject, wholePlacement, width,
  type Diamond, type Point,
} from "./projection";

type Animation = { start: number; duration: number; draw: (t: number) => void };

export class BoardCamera {
  readonly view: Diamond = { span: closeWidth, turn: 0, pan: { x: 0, y: 0 } };
  private frameHeight = height;
  private stop = wholePlacement(height, width);
  private buttons = 200;
  private animation?: Animation;
  private holding = false;
  private pending?: Tile[];
  private orientation = 0;
  private closeCentre?: Tile;
  scale = 1;

  constructor(state: BattleState, private now = () => performance.now()) {
    const allies = state.units.filter(u => u.faction === "ally" && onBoard(u));
    if (allies.length) {
      const mean = (key: keyof Tile) => allies.reduce((sum, u) => sum + u[key], 0) / allies.length;
      pin(this.view, { column: mean("column"), row: mean("row") }, { x: centre.x, y: centre.y + 85 });
    }
  }

  get whole() { return this.view.span <= this.stop.span + .01; }

  resize(ratio: number, cssWidth: number) {
    const fit = this.whole;
    this.frameHeight = height * ratio;
    this.stop = wholePlacement(this.frameHeight, cssWidth);
    this.buttons = 51 * width / cssWidth;
    if (fit || this.whole) this.fit();
  }

  private fit() {
    this.view.span = this.stop.span;
    this.view.pan = { ...this.stop.pan };
  }

  toggle() {
    this.finish();
    if (this.whole) {
      this.view.span = closeWidth;
      if (this.closeCentre) pin(this.view, this.closeCentre, centre);
    } else {
      this.closeCentre = unproject(centre, this.view);
      this.fit();
    }
  }

  private animate(draw: Animation["draw"]) {
    if (!this.scale || this.holding) return draw(1);
    this.animation = { start: this.now(), duration: 185 * this.scale, draw };
  }

  tick() {
    if (!this.animation || this.holding) return false;
    const { start, duration, draw } = this.animation;
    const t = Math.min(1, (this.now() - start) / duration);
    draw(1 - (1 - t) ** 3);
    if (t === 1) this.animation = undefined;
    return true;
  }

  private finish() {
    this.animation?.draw(1);
    this.animation = undefined;
  }

  rotate(delta: number, focus?: Tile) {
    this.finish();
    const tile = unproject(centre, this.view);
    const start = this.orientation;
    this.orientation += delta;
    const anchor = focus && !this.whole ? project(focus, this.view) : centre;
    const keepFocus = !this.whole && focus && Math.abs(anchor.x - centre.x) < width / 2 &&
      Math.abs(anchor.y - centre.y) < this.frameHeight / 2;
    this.animate(t => {
      this.view.turn = start + delta * t;
      if (!this.whole) pin(this.view, keepFocus ? focus : tile, keepFocus ? anchor : centre);
    });
  }

  hold(value: boolean) {
    this.holding = value;
    if (!value && this.pending) {
      const next = this.pending;
      this.pending = undefined;
      this.follow(next);
    }
  }

  slide(from: Point, to: Point, zoom = 1) {
    if (this.whole && zoom <= 1) return;
    this.finish();
    const tile = unproject(from, this.view);
    this.view.span = Math.min(2 * closeWidth, this.view.span * zoom);
    if (this.whole) this.fit();
    else pin(this.view, tile, to);
  }

  follow(tiles: Tile[]) {
    if (!tiles.length || this.whole) return;
    if (this.holding) {
      this.pending = tiles;
      return;
    }
    this.finish();
    const points = tiles.map(tile => project(tile, this.view));
    const margin = this.view.span;
    const top = centre.y - this.frameHeight / 2, bottom = height - top;
    if (points.every(({ x, y }) => x >= .32*margin && x <= width - .32*margin &&
      y >= top + .62*margin && y <= bottom - .14*margin &&
      (x < width - 3 * this.buttons || y < bottom - this.buttons))) return;
    const last = points.at(-1)!;
    const start = { ...this.view.pan };
    // Frame the action together where possible. At high zoom favour the target.
    const shift = (key: keyof Point, room: number, aim: number) => {
      const values = points.map(p => p[key]);
      const min = Math.min(...values), max = Math.max(...values);
      return aim - (max - min <= room ? (max + min) / 2 : last[key]);
    };
    const dx = shift("x", width - margin, centre.x);
    const dy = shift("y", this.frameHeight - margin - this.buttons, centre.y + margin / 4);
    this.animate(t => { this.view.pan = { x: start.x + dx * t, y: start.y + dy * t }; });
  }
}

// Selection, inspection and the most recent action are independent of the
// playback speed. Don't re-centre on a render of an unchanged position.
export function subjects(before: BattleState, after: BattleState, focusId?: string | null): Tile[] {
  const targets: Tile[] = [];
  const include = (id: unknown) => {
    const unit = after.units.find(u => u.id === id);
    if (unit) targets.push(unit);
  };
  if (before.selectedUnitId !== after.selectedUnitId) include(after.selectedUnitId);
  include(focusId);
  for (const u of after.units) {
    const old = before.units.find(v => v.id === u.id);
    if (old && onBoard(u) && (old.row !== u.row || old.column !== u.column ||
        (u.faction === "enemy" && u.hasActed && !old.hasActed))) include(u.id);
  }
  for (const e of after.log.slice(before.log.length)) {
    if (e.type === "attack") {
      include(e.attackerId);
      include(e.targetId);
    } else if (e.type === "cast") {
      include(e.casterId);
      for (const hit of e.hits) include(hit.targetId);
    } else if ("targetId" in e) include(e.targetId);
  }
  return targets;
}
