import { afterEach, expect, test, vi } from "vitest";
import { step } from "../components/DirectionPad";
import { prepareBattle } from "../src/translate/prepareBattle";
import { readView, saveView } from "../src/story/storage";
import { BoardCamera } from "../src/engine/scene/camera";
import {
  boardDirection, centre, closeWidth, covers, depthOrder, directions, groundTile,
  limitSlide, project, screenToSquare, wholeWidth, unproject, type Diamond,
} from "../src/engine/scene/projection";

const middle = { column: 4, row: 4 };
const all = Array.from({ length: 100 }, (_, i) => ({ column: i % 10, row: Math.floor(i / 10) }));
const phone = { left: 8, top: 54, width: 304, height: 304 } as DOMRect;
const view: Diamond = { turn: 0, span: closeWidth, pan: { x: 0, y: 0 } };

test.each([0, 1, 2, 3])("all ground taps invert at quarter turn %i", turn => {
  for (const span of [wholeWidth(1200), closeWidth, closeWidth * 2]) {
    for (const pan of [view.pan, { x: 141, y: -107 }]) {
      const camera = { turn, span, pan };
      for (const tile of all) {
        const { x,y } = project(tile, camera);
        expect(screenToSquare(phone, { clientX: 8 + x*304/1200, clientY: 54 + y*304/1200 }, camera)).toEqual(tile);
      }
    }
  }
});

test("diamond boundaries have a single owner and body taps use the ground", () => {
  const { x, y } = project(middle, view);
  const tap = (a: number, b: number) => groundTile({ x: x + a, y: y + b }, view);
  expect(tap(60,-30)).toEqual(middle);
  expect(tap(60,-30.01)).toEqual({ column: 4, row: 3 });
  expect(tap(-60,30)).toEqual({ column: 4, row: 5 });
  expect(tap(120,0)).toEqual({ column: 5, row: 4 });
  expect(tap(-120,0)).toEqual({ column: 4, row: 5 });
  expect(tap(0,-60)).toEqual(middle);
  expect(tap(0,60)).toEqual({ column: 5, row: 5 });
  expect(tap(0,-80)).toEqual({ column: 3, row: 3 });
});

test.each([0,1,2,3])("pad and keyboard arrows, layering and overlap at turn %i", turn => {
  const camera = { ...view, turn };
  const corners = [all[0], all[9], all[99], all[90]];
  const actors = corners.map((standing, i) => ({ ...corners[(i + 2) % 4], standing }));
  const order = depthOrder(actors, camera, actor => actor.standing);
  expect(order[0].standing).toEqual(corners[(4-turn)%4]);
  expect(order.at(-1)!.standing).toEqual(corners[(6-turn)%4]);
  const origin = project(middle, camera);
  const neighbours = directions.map(key => step(middle, boardDirection(key, turn)));
  expect(neighbours.map(tile => {
    const point = project(tile, camera);
    return [Math.sign(point.x - origin.x), Math.sign(point.y - origin.y)];
  })).toEqual([[1,-1],[1,1],[-1,1],[-1,-1]]);
  const front = step(neighbours[1], boardDirection("Down", turn));
  expect(covers(front, middle, camera)).toBe(true);
  expect(covers(middle, front, camera)).toBe(false);
  expect(covers(neighbours[1], neighbours[2], camera)).toBe(false);
  expect(covers(middle, middle, camera)).toBe(false);
});

test("sliding keeps the board in view even at a corner, pinch is bounded and focus waits for release", () => {
  const camera = new BoardCamera(prepareBattle("hold-the-pass")!.initialState!);
  camera.scale = 0;
  for (let i = 0; i < 4; i++) {
    camera.rotate(1);
    camera.slide(centre, { x: 14000, y: -12345 }, 60);
    expect(camera.view.span).toBe(closeWidth * 2);
    const here = unproject(centre, camera.view);
    for (const n of [here.column, here.row]) expect(n).toBeGreaterThanOrEqual(-.50001);
    expect(Math.max(here.column, here.row)).toBeLessThan(9.50001);
    expect(limitSlide(camera.view).x).toBeCloseTo(camera.view.pan.x);
    camera.slide(centre, centre, .001);
    expect(camera.whole).toBe(true);
    expect(camera.view.pan).toEqual(view.pan);
    camera.toggle();
  }
  camera.hold(true);
  camera.follow([all[9]]);
  expect(camera.view.pan).toEqual(view.pan);
  camera.hold(false);
  expect(project(all[9], camera.view).x).toBeCloseTo(centre.x);
});

afterEach(() => vi.unstubAllGlobals());
test("view preference defaults to top and survives storage failures", () => {
  let value = "invalid";
  vi.stubGlobal("local" + "Storage", {
    getItem: () => value,
    setItem(key: string, next: string) { expect(key).toBe("legendsmith:view"); value = next; },
  });
  expect(readView()).toBe("top");
  saveView("diamonds");
  expect(readView()).toBe("diamonds");
  saveView("top");
  expect(readView()).toBe("top");
  vi.stubGlobal("local" + "Storage", undefined);
  saveView("diamonds");
  expect(readView()).toBe("top");
});

test.each([304, 374])("Whole clears the camera controls after turns and resizes at %i CSS pixels", cssWidth => {
  const camera = new BoardCamera(prepareBattle("hold-the-pass")!.initialState!);
  camera.scale = 0;
  camera.toggle();
  for (const ratio of [1, .76, .6, 1]) {
    camera.resize(ratio, cssWidth);
    const top = (1 - ratio) * 600;
    const bottom = 1200 - top - 57 * 1200 / cssWidth;
    for (let turn = 0; turn < 4; turn++) {
      expect(camera.whole).toBe(true);
      for (const column of [-.5, 9.5]) for (const row of [-.5, 9.5]) {
        const { x, y } = project({ column, row }, camera.view);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1200);
        expect(y).toBeGreaterThanOrEqual(top);
        expect(y).toBeLessThanOrEqual(bottom);
      }
      camera.rotate(1);
    }
  }
});

test("Whole ignores slides, allows a pinch and restores the same placement after zooming out", () => {
  const camera = new BoardCamera(prepareBattle("hold-the-pass")!.initialState!);
  camera.resize(.76, 304);
  camera.toggle();
  const whole = structuredClone(camera.view);
  const end = { x: 700, y: 650 };
  camera.slide(centre, end);
  expect(camera.view).toEqual(whole);
  camera.slide(centre, centre, 1.4);
  expect(camera.whole).toBe(false);
  const before = { ...camera.view.pan };
  camera.slide(centre, end);
  expect(camera.view.pan).not.toEqual(before);
  camera.slide(end, centre, .5);
  expect(camera.view).toEqual(whole);
});
