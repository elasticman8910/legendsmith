import type Phaser from "phaser";
import { onBoard, type BattleState, type BattleUnit, type Tile } from "../core/battleState";
import { faceToward, type Facing } from "../core/facing";
import { badge } from "./channelArt";
import { feedbackSince, showFeedback } from "./feedback";
import type { BoardView } from "./motion";
import { anchor, type Point } from "./projection";
import { atTile, drawNotch, highlightArea } from "./tileArt";
import { drawDimmedToken, drawToken, tokenOpacity } from "./token";

type Context = CanvasRenderingContext2D;
type Frame = (time: number) => void;
type Pose = { squash?: number; light?: number; tip?: number };

function projectile(ctx: Context, start: Point, end: Point, progress: number, magic: boolean) {
  const dx = end.x - start.x, dy = end.y - start.y;
  ctx.save();
  ctx.translate(start.x + dx * progress, start.y + dy * progress);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.strokeStyle = ctx.fillStyle = magic ? "#c0a7ff" : "#fff7d2";
  ctx.lineWidth = 6;
  ctx.shadowColor = magic ? "#945cff" : "#14120c";
  ctx.shadowBlur = magic ? 22 : 5;
  if (magic) {
    ctx.fill(new Path2D("M-64 0L0 -12V12Z"));
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
  } else ctx.stroke(new Path2D("M-66 0H0L-19 -12M0 0L-19 12"));
  ctx.restore();
}

// Only these display copies move. Phaser supplies one clock for all simultaneous orders.
export class TokenView implements BoardView {
  private frames = new Set<Frame>();
  private poses = new Map<string, Pose>();
  private shot?: (ctx: Context) => void;
  private area?: Tile[];
  private numbersShown: Phaser.GameObjects.Text[] = [];
  private time = 0;
  private cancelled = false;
  state: BattleState;

  constructor(private scene: Phaser.Scene, before: BattleState, private scale: number) {
    this.state = { ...before, selectedUnitId: null, units: before.units.map(u => ({ ...u })) };
  }

  tick(time: number) {
    this.time = time;
    for (const frame of this.frames) frame(time);
  }

  private animate(ms: number, draw: (progress: number) => void) {
    return new Promise<void>(resolve => {
      let start = this.time;
      const frame = (time: number) => {
        start ||= time;
        const progress = Math.min(1, (time - start) / (ms * this.scale));
        if (!this.cancelled) draw(progress);
        if (progress === 1 || this.cancelled) {
          this.frames.delete(frame);
          resolve();
        }
      };
      this.frames.add(frame);
    });
  }

  cancel() {
    this.cancelled = true;
    this.tick(this.time);
    for (const text of this.numbersShown) text.destroy();
  }

  private copy(unit: BattleUnit) {
    return this.state.units.find(u => u.id === unit.id)!;
  }

  async stand(unit: BattleUnit, facing: Facing) {
    this.copy(unit).facing = facing;
  }

  async walk(unit: BattleUnit, path: Tile[], slide: boolean) {
    const actor = this.copy(unit);
    const steps = path.length - 1;
    await this.animate(slide ? 120 : Math.min(450, 90 * steps), progress => {
      const i = Math.min(steps - 1, Math.floor(progress * steps));
      const a = path[i], b = path[i + 1], k = progress * steps - i;
      if (!slide) actor.facing = faceToward(a, b);
      actor.column = a.column + (b.column - a.column) * k;
      actor.row = a.row + (b.row - a.row) * k - (slide ? 0 : .065 * Math.sin(Math.PI * k));
    });
  }

  async strike(unit: BattleUnit, target: BattleUnit, ranged: boolean, impact: () => Promise<void>) {
    const actor = this.copy(unit);
    actor.facing = unit.facing;
    const { column, row } = actor;
    const dx = target.column - column, dy = target.row - row;
    const shift = (k: number) => {
      actor.column = column + dx * k;
      actor.row = row + dy * k;
    };
    const from = anchor(actor, "centre"), to = anchor(target, "centre");
    await this.animate(130, t => {
      if (ranged) {
        shift(-.09 * Math.sin(Math.PI * t) / Math.hypot(dx, dy));
        this.shot = ctx => projectile(ctx, from, to, t, unit.attackType === "magic");
      } else {
        this.poses.set(unit.id, { squash: .18 * Math.sin(Math.PI * Math.min(1, t * 2)) });
        shift(t < .4 ? -.15 * t : -.06 + .4 * (t - .4) / .6);
      }
    });
    if (this.cancelled) return;
    this.shot = undefined;
    await Promise.all([impact(), this.animate(120, t => shift(ranged ? 0 : .34 * (1 - t) ** 2))]);
  }

  async hurt(unit: BattleUnit, hp: number) {
    const actor = this.copy(unit);
    actor.hp = hp;
    const column = actor.column;
    await this.animate(120, t => {
      actor.column = column + .07 * Math.sin(4 * Math.PI * t) * (1 - t);
      this.poses.set(unit.id, { light: 1 - t });
    });
  }

  async fall(unit: BattleUnit) {
    await this.animate(300, t => this.poses.set(unit.id, { tip: t * t }));
    if (this.cancelled) return;
    this.poses.delete(unit.id);
    Object.assign(this.copy(unit), unit);
  }

  async flash(tiles: Tile[]) {
    this.area = tiles;
    await this.animate(320, () => {});
    this.area = undefined;
  }

  numbers(pops: ReturnType<typeof feedbackSince>, index?: number) {
    const here = pops.map(pop => ({ ...pop, unit: this.copy(pop.unit) }));
    this.numbersShown.push(...showFeedback(this.scene, this.state, here, false, this.scale, index));
  }

  async settle(state: BattleState) {
    this.poses.clear();
    this.shot = this.area = undefined;
    this.state = state;
  }

  draw(ctx: Context, notches: Phaser.GameObjects.Graphics, state: BattleState, inspection: string | null,
    forming: boolean, clocks: Tile[], direction?: Facing) {
    if (this.area) highlightArea(ctx, this.area);
    for (const unit of state.units.filter(onBoard)) {
      const finished = unit.faction === state.phase && unit.hasActed;
      const inspected = unit.id === inspection;
      const previewing = !!direction && unit.id === state.selectedUnitId;
      const opacity = tokenOpacity(state, unit, forming);
      const pose = this.poses.get(unit.id);
      atTile(ctx, unit, () => {
        if (pose?.squash) {
          ctx.translate(0, 96 * pose.squash);
          ctx.scale(1, 1 - pose.squash);
        }
        if (pose?.tip) {
          ctx.translate(60 - 10 * pose.tip, 49 + 6 * pose.tip);
          ctx.rotate(-Math.PI / 2 * pose.tip);
          ctx.scale(1 - .2 * pose.tip, 1 - .2 * pose.tip);
          ctx.translate(-60, -49);
          ctx.filter = 'grayscale(' + pose.tip + ')';
        }
        if (pose?.light) ctx.filter = 'brightness(' + (1 + 5 * pose.light) + ')';
        if (opacity < 1) drawDimmedToken(ctx, unit, inspected, opacity);
        else drawToken(ctx, unit, finished, inspected, previewing);
      });
      const clockHere = clocks.some(c => c.column === unit.column && c.row === unit.row);
      if (!pose?.tip) drawNotch(notches, previewing ? { ...unit, facing: direction } : unit, unit, clockHere, opacity);
      if (unit.channel || unit.silencePhases) atTile(ctx, unit, () => {
        ctx.globalAlpha = opacity;
        badge(ctx, unit);
      });
    }
    this.shot?.(ctx);
  }
}
