import { plate } from "./diamondArt";
import { tileCentre, covers, depthOrder, diamondOf, upright } from "./projection";
import type Phaser from "phaser";
import { onBoard, type BattleState, type BattleUnit, type Tile } from "../core/battleState";
import { hasHide } from "../core/beasts";
import { faceToward, type Facing } from "../core/facing";
import { badge } from "./channelArt";
import { feedbackSince, showFeedback, showFlight } from "./feedback";
import type { BoardView } from "./motion";
import { EffectKit, colors } from "./effects";
import type { Color } from "../../translate/presentation";
import { atTile, drawNotch, highlightArea } from "./tileArt";
import { drawDimmedToken, drawToken, tokenOpacity } from "./token";

type Context = CanvasRenderingContext2D;
type Frame = (time: number) => void;
type Pose = { flight?: number; squash?: number; light?: number; tip?: number; glow?: string };

// Only these display copies move. Phaser supplies one clock for all simultaneous orders.
export class TokenView implements BoardView {
  private standing = new Map<string, Tile>();
  private lift = new Map<string, number>();
  private buffer?: Context;
  private frames = new Set<Frame>();
  private poses = new Map<string, Pose>();
  readonly kit = new EffectKit((ms, frame) => this.animate(ms, frame),
    (x, y) => this.scene.cameras?.main.setScroll(x, y),
    (unit, end) => this.walk(unit, [unit, end], true));
  private area?: Tile[];
  private numbersShown: Phaser.GameObjects.Text[] = [];
  private time = 0;
  private cancelled = false;
  state: BattleState;

  constructor(private scene: Phaser.Scene, before: BattleState, private scale: number) {
    for (const { id, row, column } of before.units) this.standing.set(id, { row, column });
    this.state = { ...before, selectedUnitId: null, units: before.units.map(u => ({ ...u })) };
  }

  tick(time: number) {
    this.time = time;
    for (const frame of this.frames) frame(time);
  }

  private animate(ms: number, draw: (progress: number) => void) {
    if (this.cancelled) return Promise.resolve();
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
    this.kit.cancel();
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
      const hop = slide ? 0 : .065 * Math.sin(Math.PI * k);
      this.lift.set(unit.id, hop);
      actor.row = a.row + (b.row - a.row) * k - (diamondOf(this.scene) ? 0 : hop);
    });
    this.standing.set(unit.id, path[steps]);
    this.lift.delete(unit.id);
  }

  async cast(unit: BattleUnit, color: Color) {
    const actor = this.copy(unit);
    actor.facing = unit.facing;
    const row = actor.row;
    await this.animate(100, t => {
      const rise = .12 * Math.sin(Math.PI * t);
      this.lift.set(unit.id, rise);
      actor.row = row - (diamondOf(this.scene) ? 0 : rise);
      this.poses.set(unit.id, { glow: colors[color] });
    });
    this.poses.delete(unit.id);
  }

  async guard(unit: BattleUnit) {
    this.copy(unit).facing = unit.facing;
    await this.animate(150, t => this.poses.set(unit.id, { squash: .2 * Math.sin(Math.PI * t) }));
    this.poses.delete(unit.id);
  }

  async strike(unit: BattleUnit, target: Tile, ranged: boolean, impact: () => Promise<void>, skill = false) {
    const actor = this.copy(unit);
    actor.facing = unit.facing;
    const { column, row } = actor;
    const dx = target.column - column, dy = target.row - row;
    const shift = (k: number) => {
      actor.column = column + dx * k;
      actor.row = row + dy * k;
    };
    const magic = unit.attackType === "magic";
    const shot = ranged && !skill ? this.kit.projectile(actor, target, magic ? "bolt" : "arrow",
      magic ? "arcane" : "steel", 130) : null;
    await this.animate(130, t => {
      if (ranged) {
        shift(-.09 * Math.sin(Math.PI * t) / Math.max(1, Math.hypot(dx, dy)));
      } else {
        this.poses.set(unit.id, { squash: .18 * Math.sin(Math.PI * Math.min(1, t * 2)) });
        shift(t < .4 ? -.15 * t : -.06 + .4 * (t - .4) / .6);
      }
    });
    if (this.cancelled) return;
    if (shot) await shot;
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

  async flee(unit: BattleUnit) {
    const actor = this.copy(unit);
    this.numbersShown.push(showFlight(this.scene, unit));
    await this.animate(300, t => {
      actor.row = unit.row + (unit.faction === "ally" ? .55 : -.55) * t;
      this.poses.set(unit.id, { flight: t });
    });
    if (this.cancelled) return;
    this.poses.delete(unit.id);
    Object.assign(actor, unit);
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
    this.area = undefined;
    this.standing.clear();
    this.state = state;
  }

  draw(ctx: Context, notches: Phaser.GameObjects.Graphics, state: BattleState, inspection: string | null,
    forming: boolean, clocks: Tile[], direction?: Facing) {
    if (this.area) highlightArea(ctx, this.area);
    this.kit.draw(ctx, true);
    const marks = state.units.find(u => u.id === state.selectedUnitId)?.marks;
    const view = diamondOf(this.scene);
    const units = state.units.filter(onBoard);
    const standing = (u: BattleUnit) => this.standing.get(u.id) ?? u;
    const cursor = (this.scene as { cursor?: Tile }).cursor;
    const chosen = units.filter(u => u.id === inspection || u.id === state.selectedUnitId ||
      (cursor?.column === u.column && cursor.row === u.row));
    const order = view ? depthOrder(units, view, standing) : units;
    if (view) for (const u of order) atTile(ctx, u, () => {
      ctx.globalAlpha = tokenOpacity(state, u, forming) * (1 - (this.poses.get(u.id)?.flight ?? 0));
      plate(ctx, u, direction && u.id === state.selectedUnitId ? direction : u.facing);
    });
    for (const unit of order) {
      const flight = this.poses.get(unit.id)?.flight ?? 0;
      const faded = view && chosen.some(u => covers(unit, u, view));
      if (view) {
        ctx.save();
        upright(ctx, unit, view, this.lift.get(unit.id));
      }
      const paint = (canvas: Context) => this.drawUnit(canvas, unit, state, inspection, direction,
        marks, forming, clocks, view || flight ? undefined : notches);
      if (faded || flight) {
        // Fade the complete figure once, including every badge.
        if (!this.buffer) {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 160;
          this.buffer = canvas.getContext("2d")!;
        }
        const pos = tileCentre(unit);
        this.buffer.clearRect(0, 0, 160, 160);
        this.buffer.save();
        this.buffer.translate(80 - pos.x, 80 - pos.y);
        paint(this.buffer);
        this.buffer.restore();
        ctx.save();
        ctx.globalAlpha = (faded ? .4 : 1) * (1 - flight);
        ctx.drawImage(this.buffer.canvas, pos.x - 80, pos.y - 80);
        ctx.restore();
      } else paint(ctx);
      if (view) {
        ctx.restore();
        this.kit.draw(ctx, false, unit.id);
      }
    }
    this.kit.draw(ctx, false, view ? null : undefined);
  }

  // One figure, in local token coordinates, independent of its plate.
  private drawUnit(ctx: Context, unit: BattleUnit, state: BattleState, inspection: string | null,
    direction: Facing | undefined, marks: string[] | undefined, forming: boolean, clocks: Tile[],
    notches: Phaser.GameObjects.Graphics | undefined) {
    const finished = !unit.companion?.mountOnly && unit.faction === state.phase && unit.hasActed;
    const inspected = unit.id === inspection;
    const previewing = !!direction && unit.id === state.selectedUnitId;
    const opacity = tokenOpacity(state, unit, forming);
    const pose = this.poses.get(unit.id);
    atTile(ctx, unit, () => {
      if (pose?.glow) {
        ctx.shadowColor = pose.glow;
        ctx.shadowBlur = 28;
      }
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
    if (notches && !unit.companion?.mountOnly && !pose?.tip) drawNotch(notches, previewing ? { ...unit, facing: direction } : unit, unit, clockHere, opacity, hasHide(unit));
    if (unit.downed && state.units.some(u => u.vigil === unit.id)) atTile(ctx, unit, () => {
      const star = new Path2D("M24 0L31 16L48 23L31 30L24 46L17 30L0 23L17 16Z");
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#161328";
      ctx.fillStyle = "#ffe590";
      ctx.stroke(star);
      ctx.fill(star);
    });
    const linked = unit.lifelink || state.units.some(u => u.lifelink === unit.id);
    if (linked || unit.haste) atTile(ctx, unit, () => {
      // Keep the centre letters and HP bar clear.
      for (const x of [17, 103]) {
        if (x === 17 ? !linked : !unit.haste) continue;
        ctx.save();
        ctx.translate(x, 71);
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, 2 * Math.PI);
        ctx.fillStyle = "#111629";
        ctx.fill();
        ctx.strokeStyle = x === 17 ? "#70f5d3" : "#ffd577";
        ctx.lineWidth = 5;
        if (x === 17) {
          for (const dx of [-6, 6]) {
            ctx.beginPath();
            ctx.arc(dx, 0, 8, 0, 2 * Math.PI);
            ctx.stroke();
          }
        } else ctx.stroke(new Path2D("M-10 10L0 1L10 10 M-10 0L0 -9L10 0"));
        ctx.restore();
      }
    });
    if (unit.hexedUntil && !unit.downed) atTile(ctx, unit, () => {
      const x = linked ? 103 : 17;
      ctx.beginPath();
      ctx.arc(x, 71, 18, 0, 2 * Math.PI);
      ctx.fillStyle = "#2a173f";
      ctx.fill();
      ctx.strokeStyle = "#e3aeff";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#f7daff";
      ctx.font = "bold 30px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("H", x, 81);
    });
    if (unit.weakened && !unit.downed) atTile(ctx, unit, () => {
      ctx.fillStyle = "#381b42";
      ctx.beginPath();
      ctx.arc(22, 82, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f7afff";
      ctx.font = "bold 26px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("↓", 22, 90);
    });
    if (unit.bleed && !unit.downed) atTile(ctx, unit, () => {
      const drop = new Path2D("M98 39Q78 62 78 74A20 20 0 0 0 118 74Q118 62 98 39Z");
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#280e1b";
      ctx.fillStyle = "#ca1336";
      ctx.stroke(drop);
      ctx.fill(drop);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 33px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(unit.bleed), 98, 86);
    });
    if (hasHide(unit) && !unit.downed) atTile(ctx, unit, () => {
      ctx.fillStyle = "#042a2e";
      ctx.strokeStyle = "#8cf6db";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(28, 1, 64, 30, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#baffed";
      ctx.font = "bold 26px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Hide", 60, 25, 59);
    });
    if (unit.ward && !unit.downed) atTile(ctx, unit, () => {
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#14172a";
      ctx.fillStyle = "#ffe78e";
      const ward = new Path2D("M79 5L116 5L113 30L98 44L82 30Z");
      ctx.stroke(ward);
      ctx.fill(ward);
      ctx.fillStyle = "#332336";
      ctx.font = "bold 26px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("W", 98, 30);
    });
    if (unit.pinned || marks?.includes(unit.id)) atTile(ctx, unit, () => {
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#131620";
      if (unit.pinned) {
        ctx.save();
        if (hasHide(unit)) ctx.scale(.63, .75);
        const pin = new Path2D("M7 10H39L32 30L23 44L14 30Z");
        ctx.fillStyle = "#99e2ff";
        ctx.stroke(pin);
        ctx.fill(pin);
        ctx.restore();
      }
      if (marks?.includes(unit.id)) {
        const arrows = new Path2D("M76 10L88 10L100 24L88 38H76L88 24Z M94 10H106L118 24L106 38H94L106 24Z");
        ctx.fillStyle = "#ffce72";
        ctx.stroke(arrows);
        ctx.fill(arrows);
      }
    });
    if (unit.challenged && !unit.downed) atTile(ctx, unit, () => {
      ctx.fillStyle = "#341e27";
      ctx.fillRect(1, 1, 118, 30);
      ctx.fillStyle = "#ffce72";
      ctx.font = "bold 24px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Challenged", 60, 24, 115);
    });
    if (unit.dazzled || unit.channel || unit.silencePhases) atTile(ctx, unit, () => {
      ctx.globalAlpha = opacity;
      badge(ctx, unit, hasHide(unit));
    });
  }
}
