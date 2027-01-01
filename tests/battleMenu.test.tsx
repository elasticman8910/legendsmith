import { renderToStaticMarkup as html } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { BattleMenu, type useBattleSettings } from "../components/BattleBack";
import { Cursor, DirectionPad, startSquare, step } from "../components/DirectionPad";
import { ReachButton } from "../components/Reach";
import { selectUnit, waitUnitById } from "../src/engine/core/battleState";
import { squareBounds } from "../src/engine/scene/projection";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadPad, loadReach, readMotion, saveMotion, savePad, saveReach } from "../src/story/storage";

afterEach(() => vi.unstubAllGlobals());

test("the three preferences persist independently, with defaults for invalid or missing values", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (key: string) => data.get(key),
    setItem: (key: string, value: string) => data.set(key, value),
  });
  const load = () => [readMotion(), loadPad(), loadReach()];
  expect(load()).toEqual(["normal", false, true]);
  saveMotion("fast");
  savePad(true);
  saveReach(false);
  expect(data.get("legendsmith:pad")).toBe("on");
  expect(load()).toEqual(["fast", true, false]);
  saveMotion("off");
  savePad(false);
  expect(data.get("legendsmith:pad")).toBe("off");
  expect(load()).toEqual(["off", false, false]);
  for (const key of data.keys()) data.set(key, "invalid");
  expect(load()).toEqual(["normal", false, true]);
  vi.stubGlobal("local" + "Storage", undefined);
  savePad(true);
  saveMotion("fast");
  expect(load()).toEqual(["normal", false, true]);
});

function menu(reduced: boolean, enabled: boolean, storyHref?: string) {
  const settings: ReturnType<typeof useBattleSettings> = {
    reduced, motion: reduced ? "off" : "fast", choose: vi.fn(),
    sprites: { enabled: false, toggle: vi.fn() },
    pad: { enabled: false, toggle: vi.fn() }, reach: { enabled, toggle: vi.fn() },
  };
  return html(<>
    <BattleMenu settings={settings} pause={vi.fn()} storyHref={storyHref} outcome={null} />
    <ReachButton {...settings.reach} />
  </>);
}

test("standalone Leave links to Battles, story Leave must ask first", () => {
  expect(menu(false, true)).toContain('href="/battle"');
  const story = menu(false, true, "/story/test");
  expect(story).toContain(">Leave battle</button>");
  expect(story).not.toContain('href="/story/test"');
});

test("the device overrides all three motion buttons", () => {
  const reduced = menu(true, true);
  expect(reduced.match(/disabled=""/g)).toHaveLength(3);
  expect(reduced).toContain('aria-pressed="true">Off');
  expect(reduced).toContain("device’s reduced motion");
  expect(menu(false, true)).toContain('aria-pressed="true">Fast');
});

test.each([true, false])("menu and header reflect the same Reach value (%s)", enabled => {
  const markup = menu(false, enabled);
  expect(markup).toContain('aria-label="Enemy reach" aria-checked="' + enabled + '"');
  expect(markup).toContain('class="reach" aria-pressed="' + enabled + '"');
});

test("the cursor starts on the selection, otherwise the first unfinished standing ally", () => {
  const state = prepareBattle("the-proving-ground")!.initialState!;
  expect(startSquare(state)).toEqual({ column: 3, row: 9 });
  expect(startSquare(selectUnit(state, "mage"))).toEqual({ column: 6, row: 9 });
  const next = waitUnitById(state, "fighter");
  expect(startSquare(next)).toEqual({ column: 4, row: 9 });
  const units = next.units.map(u => u.id === "guard" ? { ...u, downed: true } : u);
  expect(startSquare({ ...next, units })).toEqual({ column: 5, row: 9 });
});

test("each direction steps one square and stops at the board edges", () => {
  const first = { column: 0, row: 0 }, last = { column: 9, row: 9 };
  expect(step(first, "Up")).toEqual(first);
  expect(step(first, "Left")).toEqual(first);
  expect(step(last, "Right")).toEqual(last);
  expect(step(last, "Down")).toEqual(last);
  expect(step(step(first, "Right"), "Down")).toEqual({ column: 1, row: 1 });
  expect(step(step(last, "Up"), "Left")).toEqual({ column: 8, row: 8 });
});

test("the projected cursor and pad describe the same square", () => {
  const cursor = { column: 3, row: 9 };
  const brackets = html(<Cursor tile={cursor} />);
  const bounds = squareBounds(cursor);
  expect(brackets).toContain("left:" + bounds.left);
  expect(brackets).toContain("top:" + bounds.top);
  const pad = html(<DirectionPad cursor={cursor} point={vi.fn()} select={vi.fn()} paused={false} />);
  expect(pad).toContain("Column 4, row 10");
  expect(pad.match(/<button/g)).toHaveLength(5);
});
