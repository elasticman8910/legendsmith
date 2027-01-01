import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { createBattle } from "../src/engine/scene/battle";
import type { MotionBoard } from "../src/engine/scene/motion";
import { drawPerson } from "../src/engine/scene/spriteFigure";
import { SpriteView } from "../src/engine/scene/spriteView";
import { prepareBattle } from "../src/translate/prepareBattle";

vi.mock("phaser", () => ({ default: { Scene: class {}, Game: class {}, Scale: {} } }));
vi.mock("../src/engine/scene/spriteFigure", () => ({ drawPerson: vi.fn() }));
vi.mock("../src/engine/scene/spriteMarks", () => ({ spriteMarks: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

const state = prepareBattle("the-proving-ground")!.initialState!;
const ally = { ...state.units.find(u => u.id === "fighter")!, hasActed: true };
const enemy = { ...ally, id: "other", faction: "enemy" as const };
const turn = { ...state, phase: "ally" as const, units: [ally, enemy] };

async function readyScene() {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("document", { hidden: false, createElement: vi.fn() });
  vi.stubGlobal("createImageBitmap", async () => ({}));
  vi.stubGlobal("fetch", async (url: string) => ({
    ok: true, blob: async () => new Blob(), json: () => JSON.parse(readFileSync("public" + url, "utf8")),
  }));
  const { scene } = createBattle({} as HTMLElement, "normal");
  scene.sprites.sync(true, turn);
  await vi.waitFor(() => expect(turn.units.every(u => scene.sprites.person(u))).toBe(true));
  return scene;
}

test("the idle clock advances before playback ticks and is checked once per update", async () => {
  const scene = await readyScene();
  const due = vi.spyOn(scene.sprites, "due");
  const frames: number[] = [];
  const view = { tick: () => frames.push(scene.sprites.idle) };
  scene.motion = { playing: true, view, scale: 1 } as unknown as MotionBoard;
  scene.update(75);
  scene.update(110);
  scene.update(150);
  expect(frames).toEqual([1, 1, 2]);
  expect(due).toHaveBeenCalledTimes(3);
  scene.motion = { playing: false, scale: 1 } as MotionBoard;
  scene.update(225);
  expect(due).toHaveBeenCalledTimes(4);
  expect(scene.sprites.idle).toBe(3);
  vi.stubGlobal("document", { hidden: true });
  scene.update(300);
  expect(scene.sprites.idle).toBe(3);
});

test("on the player's turn only the acted ally holds still", async () => {
  const scene = await readyScene();
  Object.defineProperty(scene, "diamond", { value: { turn: 0 } });
  const ctx = { save: vi.fn(), translate: vi.fn(), restore: vi.fn() } as unknown as CanvasRenderingContext2D;
  class View extends SpriteView {
    progress(unit: typeof ally) {
      this.drawUnit(ctx, unit, turn, null, undefined, undefined, false, [], undefined);
      return vi.mocked(drawPerson).mock.lastCall![3].progress;
    }
  }
  const view = new View(scene, turn, 1);
  scene.sprites.due(75, 1);
  const first = view.progress(enemy);
  expect(view.progress(ally)).toBe(0);
  scene.sprites.due(150, 1);
  expect(view.progress(enemy)).not.toBe(first);
  expect(view.progress(ally)).toBe(0);
  scene.sprites.due(225, 0);
  expect(view.progress(enemy)).toBe(0);
});
