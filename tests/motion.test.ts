import { afterEach, expect, test, vi } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { selectUnit, type BattleState, type Tile } from "../src/engine/core/battleState";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { attackUnit } from "../src/engine/core/combat";
import { speedHold } from "../components/holdSpeed";
import { scheduleEnemy } from "../components/useEnemyTurn";
import { changes, motionScale, Playback, type UnitView } from "../src/engine/scene/playback";
import { MotionBoard } from "../src/engine/scene/motion";
import { TokenView } from "../src/engine/scene/tokenView";
import { anchor, screenToSquare, tileCentre } from "../src/engine/scene/projection";
import { releasePress } from "../src/engine/scene/gridPointer";
import { readMotion } from "../src/story/storage";

const base = () => prepareBattle("the-proving-ground")!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const tile = (column: number, row: number) => ({ column, row });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function fight(id = "fighter", range = 1, hp = 60) {
  const before = selectUnit(base(), id);
  Object.assign(unit(before, id), tile(4, 6));
  Object.assign(unit(before, "enemy_fighter"), tile(4, 6 - range), { hp });
  return before;
}

function record(before: BattleState, after: BattleState, route: Tile[] | null = null) {
  vi.useFakeTimers();
  const calls: string[] = [];
  const order = (name: string) => {
    calls.push(name);
    return new Promise<void>(resolve => setTimeout(resolve, 100));
  };
  const view: UnitView = {
    stand: (_, facing) => order("stand " + facing),
    walk: (_, path, slide) => order(slide ? "slide" : "walk " + path.length),
    strike: async (_, target, ranged, impact) => {
      await order((ranged ? "ranged " : "melee ") + target.id);
      await impact();
    },
    hurt: (_, hp) => order("hurt " + hp),
    fall: () => order("fall"),
    flee: unit => order("flee " + unit.id),
    settle: () => order("settle"),
    flash: () => order("flash"),
    numbers: () => calls.push("number"),
  };
  const play = new Playback(view, after, before, route, () => {});
  return { play, calls };
}

test.each([
  ["fighter", 1, 60, ["melee enemy_fighter", "number", "hurt 47"]],
  ["mage", 2, 60, ["ranged enemy_fighter", "number", "hurt 47"]],
  ["scout", 1, 60, ["melee enemy_fighter", "number", "hurt 50", "melee enemy_fighter", "number", "hurt 45"]],
  ["fighter", 1, 10, ["melee enemy_fighter", "number", "hurt 0", "fall"]],
] as const)("ordered %s attack at distance %i against %i HP", async (id, range, hp, expected) => {
  const before = fight(id, range, hp);
  const { play, calls } = record(before, attackUnit(before, "enemy_fighter"));
  expect(calls).toEqual([expected[0]]);
  await vi.runAllTimersAsync();
  await play.done;
  expect(calls).toEqual([...expected, "settle"]);
});

test("a combined move and attack waits for the walk before striking", async () => {
  const before = fight("fighter", 3);
  const after = attackUnit(moveUnit(before, 4, 4), "enemy_fighter");
  const { play, calls } = record(before, after);
  await vi.advanceTimersByTimeAsync(99);
  expect(calls).toEqual(["walk 3"]);
  await vi.runAllTimersAsync();
  await play.done;
  expect(calls).toEqual(["walk 3", "stand up", "melee enemy_fighter", "number", "hurt 47", "settle"]);
});

test("an adjacent interceptor receives the melee hit", async () => {
  const before = fight("mage", 2);
  Object.assign(unit(before, "guard"), tile(4, 5));
  const after = attackUnit(before, "enemy_fighter");
  expect(after.log[0]).toMatchObject({ aimedId: "enemy_fighter", targetId: "guard" });
  const { calls } = record(before, after);
  await vi.runAllTimersAsync();
  expect(calls[0]).toBe("melee guard");
});

test("a ranged interception passes the actual hit to the projectile", async () => {
  const before = fight("mage", 3);
  unit(before, "mage").stats.range = 3;
  Object.assign(unit(before, "guard"), tile(4, 4));
  const { calls } = record(before, attackUnit(before, "enemy_fighter"));
  await vi.runAllTimersAsync();
  expect(calls[0]).toBe("ranged guard");
});

test("the released drag wins over the shortest route, and undo produces no playback", async () => {
  const before = fight();
  const moved = moveUnit(before, 5, 6);
  const { calls } = record(before, moved, [tile(4, 6), tile(4, 7), tile(5, 7), tile(5, 6)]);
  await vi.runAllTimersAsync();
  expect(calls[0]).toBe("walk 4");
  expect(changes(moved, undoMove(moved))).toEqual({ events: [], moves: [] });
});

test("a short board press leaves the walk playing and an outside button still settles it", async () => {
  vi.useFakeTimers();
  const before = fight();
  const after = moveUnit(before, 6, 6);
  const board = new MotionBoard({} as Phaser.Scene, before, 1, vi.fn());
  board.transition(before, after, null);
  board.view.tick(100);
  board.view.tick(145);
  expect(unit(board.view.state, "fighter").column).toBe(4.5);
  const skip = vi.spyOn(board, "skip");
  const speed = vi.fn();
  const hold = speedHold(() => board.playing, speed);
  const press = { origin: tile(5, 6), route: null, time: 120, skipped: hold.start(1) };
  vi.advanceTimersByTime(299);
  hold.release(1);
  vi.advanceTimersByTime(1);
  expect(speed).not.toHaveBeenCalled();
  expect(skip).not.toHaveBeenCalled();
  expect(board.playing).toBe(true);
  const release = releasePress(after, press, press.origin);
  expect(release.tap).toBeNull();
  expect(release.state).toBe(after);
  expect(board.skip()).toBe(true);
  expect(board.view.state).toBe(after);
  await board.done;
  board.view.tick(800);
  expect(board.view.state).toBe(after);
  expect(unit(before, "fighter").column).toBe(4);
  expect(board.skip()).toBe(false);
});

test.each([["normal", 90], ["fast", 45]] as const)("real walk clock in %s mode", async (mode, duration) => {
  const s = fight();
  const view = new TokenView({} as Phaser.Scene, s, motionScale(mode, false));
  const actor = unit(s, "fighter");
  const walk = view.walk(actor, [actor, tile(5, 6)], false);
  view.tick(100);
  view.tick(100 + duration / 2);
  expect(unit(view.state, actor.id)).toMatchObject({ column: 4.5, facing: "right" });
  view.tick(100 + duration);
  await walk;
  expect(unit(view.state, actor.id)).toMatchObject(tile(5, 6));
});

test("stored settings, reduced motion and off bypass playback", () => {
  expect(readMotion()).toBe("normal");
  for (const mode of ["fast", "off", "other"]) {
    vi.stubGlobal("local" + "Storage", { getItem: (key: string) => key === "legendsmith:motion" ? mode : null });
    expect(readMotion()).toBe(mode === "other" ? "normal" : mode);
  }
  const s = fight();
  for (const scale of [motionScale("off", false), motionScale("fast", true)]) {
    const board = new MotionBoard({} as Phaser.Scene, s, scale, vi.fn());
    board.transition(s, moveUnit(s, 5, 6), null);
    expect(board.playing).toBe(false);
  }
});

test("enemy delay starts only when the previous playback signals done", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  let finish!: () => void;
  const done = new Promise<void>(resolve => { finish = resolve; });
  const act = vi.fn();
  scheduleEnemy({ done, scale: 1, skip: () => false }, act);
  await vi.advanceTimersByTimeAsync(5000);
  expect(act).not.toHaveBeenCalled();
  finish();
  await vi.advanceTimersByTimeAsync(149);
  expect(act).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(act).toHaveBeenCalledOnce();
});

test("projection and pointer inverse agree at both phone widths", () => {
  for (const width of [320, 390]) for (const square of [tile(0, 0), tile(5, 6), tile(9, 9)]) {
    const box = { left: 5, top: 20, width, height: width } as DOMRect;
    const { x, y } = tileCentre(square);
    expect(screenToSquare(box, { clientX: 5 + x * width / 1200, clientY: 20 + y * width / 1200 })).toEqual(square);
    expect(anchor(square, "head").y).toBeLessThan(anchor(square, "centre").y);
    expect(anchor(square, "feet").y).toBeGreaterThan(anchor(square, "centre").y);
  }
});

test("the real view holds HP until each impact, with two hits 250ms apart", async () => {
  const before = fight("scout");
  const after = attackUnit(before, "enemy_fighter");
  const view = new TokenView({} as Phaser.Scene, before, 1);
  const numbers = vi.spyOn(view, "numbers").mockImplementation(() => {});
  const play = new Playback(view, after, before, null, () => view.cancel());
  const frame = async (time: number) => {
    view.tick(time);
    await new Promise(resolve => setTimeout(resolve, 0));
    return unit(view.state, "enemy_fighter").hp;
  };
  await frame(100);
  expect(await frame(229)).toBe(60);
  expect(numbers).not.toHaveBeenCalled();
  expect(await frame(230)).toBe(50);
  await frame(350);
  expect(await frame(479)).toBe(50);
  expect(await frame(480)).toBe(45);
  expect(numbers).toHaveBeenCalledTimes(2);
  await frame(600);
  await play.done;
  expect(view.state).toBe(after);
});

test("a push slides only after impact", async () => {
  const before = fight("guard");
  const target = unit(before, "enemy_fighter");
  const after = attackUnit(before, target.id);
  Object.assign(unit(after, target.id), tile(4, 4));
  Object.assign(after.log[0], { pushed: true });
  const { calls } = record(before, after);
  await vi.runAllTimersAsync();
  expect(calls).toEqual(["melee enemy_fighter", "number", "hurt 50", "slide", "settle"]);
});

test("enemy cast flashes before simultaneous impacts", async () => {
  const before = base();
  const after = structuredClone(before);
  const hits = ["guard", "fighter"].map(targetId => ({ targetId, damage: 10, targetHpAfter: 50, defeated: false }));
  after.log.push({ type: "cast", turn: 1, casterId: "enemy_mage", followUps: 0, skill: "Flame Cross",
    origin: tile(4, 6), centre: tile(4, 9), tiles: [tile(4, 9), tile(3, 9)], hits });
  const { calls } = record(before, after);
  expect(calls).toEqual(["flash"]);
  await vi.advanceTimersByTimeAsync(100);
  expect(calls).toEqual(["flash", "number", "hurt 50", "hurt 50"]);
  await vi.runAllTimersAsync();
  expect(calls.at(-1)).toBe("settle");
});

test("a fleeing target retreats after the hit instead of falling", async () => {
  const before = fight("fighter", 1, 20);
  before.exit_triggers = [{ condition: "hp_below_pct", target_id: "enemy_fighter", threshold: .25, action: "flee_battle" }];
  const { play, calls } = record(before, attackUnit(before, "enemy_fighter"));
  await vi.runAllTimersAsync();
  await play.done;
  expect(calls).toEqual(["melee enemy_fighter", "number", "hurt 7", "flee enemy_fighter", "settle"]);
});

test.each([1, .5])("a 300 ms hold speeds the current and following walks at scale %s", async scale => {
  vi.useFakeTimers();
  const scene = { time: { timeScale: 1 }, tweens: { timeScale: 1 } } as Phaser.Scene;
  const before = fight();
  const board = new MotionBoard(scene, before, scale, vi.fn());
  const hold = speedHold(() => board.playing, on => board.double(on));
  const skip = vi.spyOn(board,"skip");
  const after = moveUnit(before, 6, 6);
  const tick = (ms: number) => {
    vi.advanceTimersByTime(ms);
    board.view.tick(board.clock.at());
  };
  expect(hold.start("Enter")).toBe(false);
  board.transition(before, after, null);
  skip.mockClear();
  expect(hold.start("Enter")).toBe(true);
  vi.advanceTimersByTime(299);
  expect(scene.time.timeScale).toBe(1);
  tick(1);
  expect(scene.time.timeScale).toBe(2);
  expect(scene.tweens.timeScale).toBe(2);
  tick(45 * scale);
  expect(unit(board.view.state,"fighter").column).toBeCloseTo(5);
  expect(skip).not.toHaveBeenCalled();
  tick(45 * scale);
  await board.done;
  expect(board.view.state).toBe(after);
  board.transition(before, after, null);
  tick(0);
  tick(45 * scale);
  expect(unit(board.view.state,"fighter").column).toBeCloseTo(5);
  hold.release("Enter");
  expect(scene.tweens.timeScale).toBe(1);
  expect(scene.time.timeScale).toBe(1);
  tick(45 * scale);
  expect(unit(board.view.state,"fighter").column).toBeCloseTo(5.5);
  tick(45 * scale);
  await board.done;
  expect(board.view.state).toBe(after);
});
