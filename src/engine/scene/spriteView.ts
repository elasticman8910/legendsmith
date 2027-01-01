import type { BattleUnit, Tile } from "../core/battleState";
import { faceToward, type Facing } from "../core/facing";
import { face } from "../../translate/unitNames";
import { diamondOf, upright, type Diamond } from "./projection";
import { pathPosition, views } from "./spriteLibrary";
import { drawPerson, type Drawing } from "./spriteFigure";
import { spriteMarks } from "./spriteMarks";
import { stageOf } from "./spriteStage";
import { drawTrail, sweepDrawing, sweepHits, sweepMs } from "./spriteSweep";
import type { Side } from "./statusMarks";
import { TokenView } from "./tokenView";

type Context = CanvasRenderingContext2D;
type Pose = Drawing & { turn?: number; trail?: number; opacity?: number; shake?: number; settle?: number };

export class SpriteView extends TokenView {
  private drawings = new Map<string, Pose>();
  private followUp?: Tile;

  protected fade(unit: BattleUnit) {
    if (!stageOf(this.scene)?.person(unit)) return super.fade(unit);
    return unit.faction === "ally" ? .62 : .88;
  }

  protected fadeBox(unit: BattleUnit) {
    return stageOf(this.scene)?.person(unit) ? { size: 440, y: 282 } : super.fadeBox(unit);
  }

  protected mark(ctx: Context, unit: BattleUnit, side: Side, draw: () => void) {
    if (!stageOf(this.scene)?.person(unit)) return super.mark(ctx,unit,side,draw);
    super.mark(ctx, unit, side, () => {
      if (side === "top") ctx.translate(0, -116);
      else ctx.translate(side === "left" ? -22 : 22, -30);
      draw();
    });
  }

  protected drawFigure(ctx: Context, unit: BattleUnit, finished: boolean, inspected: boolean,
    previewing: boolean, opacity: number, direction?: Facing) {
    const stage = stageOf(this.scene);
    const person = stage?.person(unit);
    if (!stage || !person) return super.drawFigure(ctx, unit, finished, inspected, previewing, opacity, direction);
    const facing = previewing && direction ? direction : unit.facing;
    const ahead = ["up","right","down","left"].indexOf(facing) + Math.round(diamondOf(this.scene)!.turn);
    const idle = !unit.hasActed && stage.idle ? ((stage.idle + face(unit.id)) % 24) / 24 : 0;
    const pose: Pose = this.drawings.get(unit.id) ?? (unit.downed ? { whole: "downed" } : { progress: idle });
    const view = views[((ahead + (pose.turn ?? 0)) % 4 + 4) % 4];
    const effect = this.poses.get(unit.id);
    if (opacity < 1) ctx.globalAlpha = .6;
    if (pose.trail) drawTrail(ctx, ahead, pose.trail, pose.opacity!, false);
    ctx.save();
    ctx.translate(pose.shake ?? 0, pose.settle ?? 0);
    drawPerson(ctx, person, view, pose, { finished, inspected, glow: effect?.glow,
      hidden: unit.stealth?.hidden, flash: effect?.light, dim: opacity < 1 });
    ctx.restore();
    if (pose.trail) drawTrail(ctx, ahead, pose.trail, pose.opacity!, true);
    spriteMarks(ctx,unit,finished,previewing);
  }

  speaker(ctx: Context, unit: BattleUnit, view: Diamond) {
    ctx.save();
    upright(ctx, unit, view);
    this.drawUnit(ctx, unit, this.state, null, undefined, undefined, false, [], undefined);
    ctx.restore();
  }

  async walk(unit: BattleUnit, path: Tile[], slide: boolean) {
    const person = stageOf(this.scene)?.person(unit);
    if (!person || slide || path.length < 2) return super.walk(unit,path,slide);
    const actor = this.copy(unit);
    const clips = unit.stealth?.hidden ? person.moves.hide : person.moves.run;
    const clip = clips[Math.min(10, path.length - 1)];
    await this.animate(clip.ms, progress => {
      const pos = pathPosition(path, clip, progress);
      actor.column = pos.column;
      actor.row = pos.row;
      actor.facing = faceToward(pos.from, pos.to);
      this.standing.set(unit.id, pos.standing);
      this.drawings.set(unit.id, { clip, progress });
    });
    this.drawings.delete(unit.id);
  }

  async guard(unit: BattleUnit) {
    if (!stageOf(this.scene)?.person(unit)) return super.guard(unit);
    this.copy(unit).facing = unit.facing;
    await this.animate(320, () => this.drawings.set(unit.id, { whole: "guard" }));
    this.drawings.delete(unit.id);
  }

  async strike(unit: BattleUnit, target: Tile & { id?: string }, ranged: boolean, impact: () => Promise<void>, skill = false) {
    const stage = stageOf(this.scene);
    const person = stage?.person(this.copy(unit));
    if (!stage || !person || ranged) return super.strike(unit,target,ranged,impact,skill);
    const actor = this.copy(unit);
    actor.facing = unit.facing;
    const second = !!this.followUp;
    const { column, row } = this.followUp ?? actor;
    this.followUp = undefined;
    const shift = (k: number, whole?: string) => {
      actor.column = column + (target.column - column) * k;
      actor.row = row + (target.row - row) * k;
      this.drawings.set(unit.id, { whole });
    };

    const left = second && person.kind === "unit_scout";
    const hit = left ? "hit_left" : "hit";
    const from = left ? .02 : -.07;
    if (left) await this.animate(90, t => shift(.02 + .14 * (1-t)**2, "hit"));
    else await this.animate(second ? 170 : 260, t => shift((second ? .16 * (1-t) : 0) + from * t, "wind"));
    await this.animate(60, t => shift(from + (.18 - from) * t, hit));
    if (this.cancelled) return;
    const again = !second && !skill && stage.doubleHit(this.state.log.length, unit.id, target.id);
    const duration = again ? 260 : 390;
    await Promise.all([impact(), this.animate(duration, t => {
      const ms = t * duration;
      if (ms <= 260) shift(ms < 130 ? .18 : .16, hit);
      else {
        const back = (ms - 260) / 130;
        shift(.16 * (1 - back), back < .45 ? hit : undefined);
      }
    })]);
    if (again) this.followUp = { column, row };
    this.drawings.delete(unit.id);
  }

  async hurt(unit: BattleUnit, hp: number) {
    const actor = this.copy(unit);
    if (!stageOf(this.scene)?.person(actor)) return super.hurt(unit,hp);
    actor.hp = hp;
    await this.animate(330, t => {
      this.drawings.set(unit.id, { whole: "hurt", shake: Math.sin(t * Math.PI * 6) * 7 * (1 - t) });
      this.poses.set(unit.id, { light: Math.max(0, 1 - 3*t) });
    });
    this.poses.delete(unit.id);
    this.drawings.delete(unit.id);
  }

  async fall(unit: BattleUnit) {
    const actor = this.copy(unit);
    if (!stageOf(this.scene)?.person(actor)) return super.fall(unit);
    await this.animate(380, t => {
      this.drawings.set(unit.id, t < .3 ? { whole: "hurt" } :
        { whole: "downed", settle: -12 * ((1 - t) / .7)**2 });
    });
    this.drawings.delete(unit.id);
    if (!this.cancelled) Object.assign(actor, unit);
  }

  async sweep(user: BattleUnit, tiles: Tile[], hit: (tile: Tile) => Promise<void>) {
    if (stageOf(this.scene)?.person(this.copy(user))?.kind !== "unit_fighter") return false;
    this.copy(user).facing = user.facing;
    const strikes = sweepHits(user, tiles);
    const impacts: Promise<void>[] = [];
    await this.animate(sweepMs, t => {
      const ms = t * sweepMs;
      this.drawings.set(user.id, sweepDrawing(ms));
      while (!this.cancelled && strikes.length && strikes[0].ms <= ms) {
        impacts.push(hit(strikes.shift()!.tile));
      }
    });
    this.drawings.delete(user.id);
    await Promise.all(impacts);
    return true;
  }

  async settle(state: typeof this.state) {
    this.drawings.clear();
    await super.settle(state);
  }
}
