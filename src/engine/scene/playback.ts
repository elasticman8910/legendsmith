import type { Point } from "./projection";
import type { BattleState, BattleUnit, Tile } from "../core/battleState";
import { distance } from "../core/combat";
import { shortestRoute } from "../core/reachability";
import { sameTile } from "../core/movement";
import type { Facing } from "../core/facing";
import type { Color } from "../../translate/presentation";
import type { EffectKit } from "./effects";
import { starts, eventClip, playClip } from "./skillClip";
import { feedbackSince } from "./feedback";

export type Motion = "normal" | "fast" | "off";
export function motionScale(mode: Motion, reduced: boolean) {
  return reduced || mode === "off" ? 0 : mode === "fast" ? .5 : 1;
}

export interface PlaybackControl {
  readonly playing?: boolean;
  pauseBetweenActions?(act: () => void): () => void;
  done: Promise<void>;
  skip(): boolean;
  scale: number;
}

export interface UnitView {
  stand(unit: BattleUnit, facing: Facing): Promise<void>;
  walk(unit: BattleUnit, path: Tile[], slide: boolean): Promise<void>;
  strike(unit: BattleUnit, target: Tile & { id?: string }, ranged: boolean, impact: () => Promise<void>, skill?: boolean): Promise<void>;
  cast?(unit: BattleUnit, color: Color): Promise<void>;
  spell?(unit: BattleUnit, kind: "harm" | "mend" | "help", color: Color,
    play: (start?: Point) => Promise<void>): Promise<boolean>;
  sweep?(unit: BattleUnit, tiles: Tile[], hit: (tile: Tile) => Promise<void>): Promise<boolean>;
  guard?(unit: BattleUnit): Promise<void>;
  kit?: Pick<EffectKit, "projectile" | "pulse" | "arc" | "shove" | "burst" | "shake">;
  hurt(unit: BattleUnit, hp: number): Promise<void>;
  fall(unit: BattleUnit): Promise<void>;
  flee(unit: BattleUnit): Promise<void>;
  settle(state: BattleState): Promise<void>;
  flash(tiles: Tile[]): Promise<void>;
  numbers(pops: ReturnType<typeof feedbackSince>, index?: number): void;
}

export type EffectView = UnitView & Required<Pick<UnitView, "kit" | "cast" | "guard">>;

function supportsEffects(view: UnitView): view is EffectView {
  return !!(view.kit && view.cast && view.guard);
}

export function changes(before: BattleState, after: BattleState) {
  const events = after.log.slice(before.log.length);
  // Moves have no log entry. Undo and cancellation restore hasMoved to false.
  const moves = after.units.filter(next => {
    // A charge moves between two hits, inside the cast clip.
    if (events.some(e => e.type === "cast" && e.landing && e.casterId === next.id)) return false;
    const old = before.units.find(u => u.id === next.id);
    const loop = next.movedFrom && next.walked; // A returning Trickster may have crossed no enemies.
    return old && (!sameTile(old, next) || loop) && next.hasMoved && !old.hasMoved;
  });
  return { moves, events };
}

export class Playback {
  private stopped = false;
  readonly done: Promise<void>;

  constructor(private view: UnitView, private after: BattleState, before: BattleState,
    route: Tile[] | null, private cancel: () => void) {
    this.done = this.play(before, route);
  }

  skip() {
    if (this.stopped) return false;
    this.stopped = true;
    this.cancel();
    void this.view.settle(this.after);
    return true;
  }

  private async play(before: BattleState, route: Tile[] | null) {
    const { after, view } = this;
    const { moves, events } = changes(before, after);
    const old = (id: string) => before.units.find(u => u.id === id)!;
    const current = (id: string) => after.units.find(u => u.id === id)!;
    for (const unit of moves) {
      const start = old(unit.id);
      const path = route && sameTile(route[0], start) && sameTile(route.at(-1)!, unit)
        ? route : shortestRoute(before, start, unit);
      await view.walk(start, path.length ? path : [start, unit], !path.length);
      if (this.stopped) return;
      await view.stand(unit, unit.facing);
    }

    if (supportsEffects(view)) {
      for (const clip of starts(before, after)) {
        if (this.stopped) return;
        await playClip(view, clip, before, after, () => this.stopped);
      }
    }
    for (const event of events) {
      if (this.stopped) return;
      const clip = eventClip(before, after, event);
      if (clip && supportsEffects(view)) {
        await playClip(view, clip, before, after, () => this.stopped);
        continue;
      }
      const pops = feedbackSince(before, after, [event]);
      if (event.type === "attack") {
        const user = current(event.attackerId);
        const target = old(event.targetId);
        const ranged = user.weapon?.pattern !== "line" && distance(user, target) > 1;
        let hp = target.hp;
        const count = event.secondDamage ? 2 : 1;
        for (let index = 0; index < count; index++) {
          if (this.stopped) return;
          await view.strike(user, target, ranged, async () => {
            if (this.stopped) return;
            hp = index === count - 1 ? event.targetHpAfter : hp - event.damage - (event.addedDamage ?? 0) - (event.iceDamage ?? 0);
            pops.forEach((pop, i) => {
              if (Number(pop.delay >= 250) === index) view.numbers(pops, i);
            });
            await Promise.all([
              index || !event.immune ? view.hurt(target, hp) : undefined,
              !index && event.burn ? view.hurt(user, user.hp) : undefined,
            ]);
          });
        }
        if (this.stopped) return;
        if (event.burn && !user.hp) await view.fall(user);
        if (!hp) await view.fall(current(target.id));
        else if (event.pushed) await view.walk(target, [target, current(target.id)], true);
      } else if (event.type === "cast") {
        if (current(event.casterId).faction === "enemy") await view.flash(event.tiles);
        if (this.stopped) return;
        view.numbers(pops);
        await Promise.all(event.hits.map(async hit => {
          const target = current(hit.targetId);
          await view.hurt(target, hit.targetHpAfter);
          if (!this.stopped && !hit.targetHpAfter) await view.fall(target);
        }));
      } else if (pops.length) view.numbers(pops);
    }
    if (!this.stopped) {
      const exits = events.filter(event => event.type === "fled");
      await Promise.all(exits.map(event => view.flee(current(event.unitId))));
    }
    if (!this.stopped) {
      this.stopped = true;
      await view.settle(after);
    }
  }
}
