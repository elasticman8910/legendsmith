import type Phaser from "phaser";
import type { Facing } from "../core/facing";
import type { BattleState, Tile } from "../core/battleState";
import { feedbackSince, showFeedback, showFlight } from "./feedback";
import { changes, Playback, type PlaybackControl, type EffectView } from "./playback";
import { starts } from "./skillClip";
import { TokenView } from "./tokenView";

export interface BoardView extends EffectView {
  readonly state: BattleState;
  tick(time: number): void;
  cancel(): void;
  draw(ctx: CanvasRenderingContext2D, notches: Phaser.GameObjects.Graphics, state: BattleState,
    inspection: string | null, forming: boolean, clocks: Tile[], direction?: Facing): void;
}

// Accumulate only the extra elapsed time. Releasing a hold never rewinds a clip.
export class PlaybackClock {
  private extra = 0;
  private since?: number;

  at(time = performance.now()) {
    return time + this.extra + (this.since === undefined ? 0 : Math.max(0, time - this.since));
  }

  double(on: boolean) {
    const now = performance.now();
    this.extra = this.at(now) - now;
    this.since = on ? now : undefined;
  }
}

export class MotionBoard implements PlaybackControl {
  private playback?: Playback;
  readonly clock = new PlaybackClock();

  double(on: boolean) {
    this.clock.double(on);
    this.scene.tweens.timeScale = this.scene.time.timeScale = on ? 2 : 1;
  }

  pauseBetweenActions(act: () => void) {
    const timer = this.scene.time.delayedCall(150 * this.scale, act);
    return () => timer.remove();
  }

  done = Promise.resolve();
  view: BoardView;

  constructor(private scene: Phaser.Scene, state: BattleState, public scale: number,
    private redraw: () => void, private View: new (scene: Phaser.Scene, state: BattleState, scale: number) => BoardView = TokenView) {
    this.view = new this.View(scene, state, scale);
  }

  transition(before: BattleState, after: BattleState, route: Tile[] | null) {
    this.skip();
    if (!this.scale) {
      showFeedback(this.scene, after, feedbackSince(before, after), true);
      for (const event of after.log.slice(before.log.length)) {
        if (event.type === "fled") showFlight(this.scene, after.units.find(u => u.id === event.unitId)!);
      }
      return;
    }
    const { moves, events } = changes(before, after);
    if (!moves.length && !events.length && !starts(before, after).length) return;
    const view = this.view = new this.View(this.scene, before, this.scale);
    const play = this.playback = new Playback(view, after, before, route, () => view.cancel());
    this.done = play.done.then(() => {
      if (this.playback !== play) return;
      this.playback = undefined;
      this.redraw();
    });
  }

  get playing() { return !!this.playback; }

  skip() {
    if (!this.playback) return false;
    this.playback.skip();
    this.playback = undefined;
    this.redraw();
    return true;
  }
}
