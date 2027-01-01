import type { BattleUnit, Tile } from "../core/battleState";
import { faceToward, type Facing } from "../core/facing";
import { face } from "../../translate/unitNames";
import { colors } from "./effects";
import type { Color } from "../../translate/presentation";
import { diamondOf, upright, type Diamond, type Point } from "./projection";
import { pathPosition, views, type Person } from "./spriteLibrary";
import { drawPerson, type Drawing } from "./spriteFigure";
import { spriteMarks } from "./spriteMarks";
import { stageOf } from "./spriteStage";
import { drawTrail, sweepDrawing, sweepHits, sweepMs } from "./spriteSweep";
import type { Side } from "./statusMarks";
import { TokenView } from "./tokenView";

type Context = CanvasRenderingContext2D;
type Pose = Drawing & { turn?: number; trail?: number; opacity?: number; shake?: number; settle?: number };

const staffHead = {
  back_r: { x: .47, y: -.69 }, front_r: { x: .47, y: -.53 },
  front_l: { x: -.54, y: -.53 }, back_l: { x: -.37, y: -.69 },
};
const facings = ["up","right","down","left"];
function aheadOf(facing: Facing, turn: number) {
  return (facings.indexOf(facing) + Math.round(turn) % 4 + 4) % 4;
}

function waiting(person: Person, unit: BattleUnit, preview: boolean, steps: number): Drawing {
  if (unit.downed) return { whole: "downed" };
  if ((unit.shield || preview) && person.look.pictures.back_r_block) return { whole: "block" };
  const clip = unit.recovery ? person.moves.recover : undefined;
  const ms = (clip ?? person.moves.idle).ms;
  const offset = (face(unit.id) % 24) / 24;
  return { clip, progress: steps ? (steps * 75 / ms + offset) % 1 : 0 };
}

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
    const ahead = aheadOf(facing, diamondOf(this.scene)!.turn);
    const pose: Pose = this.drawings.get(unit.id) ?? waiting(person, unit, previewing, finished ? 0 : stage.idle);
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
    const clips = unit.stealth?.hidden && person.moves.hide ? person.moves.hide : person.moves.run;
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
    const actor = this.copy(unit);
    actor.facing = unit.facing;
    if (unit.shield || unit.recovery) {
      actor.shield = unit.shield;
      actor.recovery = unit.recovery;
      return this.animate(320, () => {});
    }
    await this.animate(320, () => this.drawings.set(unit.id, { whole: "guard" }));
    this.drawings.delete(unit.id);
  }

  private async staff(unit: BattleUnit, color: Color | undefined, second: boolean,
    release: (start: Point) => Promise<void>, impact?: () => Promise<void>) {
    const actor = this.copy(unit);
    const { column, row, facing } = actor;
    const dx = facing === "left" ? -1 : facing === "right" ? 1 : 0;
    const dy = facing === "up" ? -1 : facing === "down" ? 1 : 0;
    const lean = (distance: number, whole?: string) => {
      actor.column = column + dx * distance;
      actor.row = row + dy * distance;
      this.drawings.set(unit.id, { whole });
    };
    if (color) this.poses.set(unit.id, { glow: colors[color] });
    await this.animate(color ? 340 : second ? 170 : 260, t => lean(-.04 * t, color ? "up" : "wind"));
    this.poses.delete(unit.id);
    await this.animate(60, t => lean(-.04 + .09 * t, "hit"));
    if (this.cancelled) return;
    const start = staffHead[views[aheadOf(facing, diamondOf(this.scene)!.turn)]];
    const effects = release(start);
    if (impact) await effects;
    if (this.cancelled) return;
    const hold = color ? 320 : 260, back = color ? 140 : 130;
    await Promise.all([impact ? impact() : effects, this.animate(hold + back, t => {
      const fraction = Math.max(0, (t * (hold + back) - hold) / back);
      lean(.05 * (1 - fraction), fraction < .45 ? "hit" : undefined);
    })]);
    this.drawings.delete(unit.id);
  }

  async spell(unit: BattleUnit, kind: "harm" | "mend" | "help", color: Color, play: (start?: Point) => Promise<void>) {
    const whole = kind === "harm" ? "up" : kind === "mend" ? "mend" : "aid";
    const actor = this.copy(unit);
    if (!stageOf(this.scene)?.person(actor)?.look.pictures["back_r_" + whole]) return false;
    actor.facing = unit.facing;
    actor.recovery = unit.recovery;
    if (kind === "harm") await this.staff(unit, color, false, play);
    else {
      this.drawings.set(unit.id, { whole });
      await this.animate(kind === "mend" ? 220 : 450, () => {});
      if (!this.cancelled) await play();
      await this.animate(200, () => {});
      this.drawings.delete(unit.id);
    }
    return true;
  }

  async strike(unit: BattleUnit, target: Tile & { id?: string }, ranged: boolean, impact: () => Promise<void>, skill = false) {
    const stage = stageOf(this.scene);
    const person = stage?.person(this.copy(unit));
    const staff = person?.kind === "unit_class_mage" || person?.kind === "unit_acolyte";
    if (!stage || !person || (ranged && (skill || !staff))) return super.strike(unit,target,ranged,impact,skill);
    const actor = this.copy(unit);
    actor.facing = unit.facing;
    const second = !!this.followUp;
    const { column, row } = this.followUp ?? actor;
    this.followUp = undefined;
    actor.recovery = undefined;
    const again = !second && !skill && stage.doubleHit(this.state.log.length, unit.id, target.id);
    if (ranged) {
      await this.staff(unit, undefined, second, start => this.kit.projectile(unit, target, "bolt", "arcane", 130, start), impact);
      if (again) this.followUp = { column, row };
      return;
    }
    const shift = (k: number, whole?: string) => {
      actor.column = column + (target.column - column) * k;
      actor.row = row + (target.row - row) * k;
      this.drawings.set(unit.id, { whole });
    };

    const left = second && !!person.look.pictures.back_r_hit_left;
    const bash = skill && !!person.look.pictures.back_r_bash_hit;
    const hit = left ? "hit_left" : bash ? "bash_hit" : "hit";
    const from = left ? .02 : -.07;
    if (left) await this.animate(90, t => shift(.02 + .14 * (1-t)**2, "hit"));
    else await this.animate(second ? 170 : 260, t => shift((second ? .16 * (1-t) : 0) + from * t, bash ? "bash_wind" : "wind"));
    await this.animate(60, t => shift(from + (.18 - from) * t, hit));
    if (this.cancelled) return;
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
    const stage = stageOf(this.scene);
    const person = stage?.person(actor);
    if (!stage || !person) return super.hurt(unit,hp);
    actor.hp = hp;
    if (hp > 0 && actor.shield && person.look.pictures.back_r_block && stage.blocked(this.state.log.length, actor, hp)) {
      const { column, row, facing } = actor;
      await this.animate(800, t => {
        const ms = t * 800;
        const fraction = Math.min(1, ms / 100, (800 - ms) / 300);
        const shift = .16 * (1 - (1 - fraction) ** 2);
        actor.column = column + (facing === "left" ? shift : facing === "right" ? -shift : 0);
        actor.row = row + (facing === "up" ? shift : facing === "down" ? -shift : 0);
        this.poses.set(unit.id, { light: Math.max(0, 1 - ms / 110) });
      });
    } else await this.animate(330, t => {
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
