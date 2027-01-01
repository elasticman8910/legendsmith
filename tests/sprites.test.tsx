import { existsSync, readFileSync } from "node:fs";
import type Phaser from "phaser";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { BattleMenu } from "../components/BattleBack";
import { readSprites, saveSprites } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import type { BattleUnit, Tile } from "../src/engine/core/battleState";
import { frontTiles } from "../src/engine/core/facing";
import { depthOrder } from "../src/engine/scene/projection";
import { blend, chooseLooks, pathPosition, views, type Pack, type Person } from "../src/engine/scene/spriteLibrary";
import { SpriteStage } from "../src/engine/scene/spriteStage";
import { SpriteView } from "../src/engine/scene/spriteView";
import { sweepHits } from "../src/engine/scene/spriteSweep";
import { playClip } from "../src/engine/scene/skillClip";
import { castArea } from "../src/engine/core/area";

afterEach(() => vi.unstubAllGlobals());

const root = "public/art/units/";
const read = (path: string) => JSON.parse(readFileSync(root + path, "utf8"));
const pack: Pack = read("index.json");
const moves: Person["moves"] = read("unit_fighter/moves_m.json");
const state = prepareBattle("the-proving-ground")!.initialState!;
const fighter = { ...state.units.find(u => u.id === "fighter")!, row: 4, column: 4 };
const enemy: BattleUnit = { ...fighter, id: "other", faction: "enemy", row: 3 };
const camera = { span: 240, pan: { x: 0, y: 0 }, turn: 0 };

test("every listed look, joint and motion in version 2 is usable in four directions", () => {
  expect(pack).toMatchObject({ version: 2, body: 200 });
  const drawings: Record<string, string[]> = {
    unit_fighter: ["guard","sweep_hold","sweep_1","sweep_2","sweep_3","sweep_4"],
    unit_scout: ["guard","hit_left"],
    unit_guard: ["bash_wind","bash_hit","block"],
    unit_class_mage: ["up","aid"],
    unit_acolyte: ["mend","aid"],
    unit_monk: ["hit_left","aid","recover"],
  };
  expect(Object.keys(pack.classes).sort()).toEqual(Object.keys(drawings).sort());
  for (const [kind, art] of Object.entries(pack.classes)) {
    const staff = art.weapon === "staff";
    const monk = kind === "unit_monk";
    expect(art.looks).toHaveLength(4);
    for (const { id, pictures, rows, legs, body } of art.looks) {
      expect(existsSync(root + kind + "/look_" + id + ".webp")).toBe(true);
      if (monk) expect(legs).toBeTruthy();
      expect(existsSync(root + kind + "/legs_" + (legs ?? body) + ".webp")).toBe(true);
      expect(!!rows).toBe(staff || monk);
      for (const view of views) {
        const extra = [...drawings[kind]];
        if (staff || (kind === "unit_guard" && view.startsWith("back"))) extra.push("ready_lo","run_lo");
        if (staff) extra.push("ready_hi","run_hi","ready_halo","ready_gem");
        for (const drawing of ["ready","run","wind","hit","hurt","downed",...extra]) {
          expect(pictures[view + "_" + drawing]).toHaveLength(6);
        }
        if (rows) for (const name of monk ? ["ready","run","recover"] : ["ready","run"]) {
          expect(rows[view+"_"+name]).toHaveLength(7);
        }
      }
      if (kind === "unit_fighter") expect(pictures.back_r_run_lo).toHaveLength(6);
    }
    for (const [body, { legs }] of Object.entries(art.bodies)) {
      if (staff) expect(legs.thigh).toBeUndefined();
      else expect(legs.thigh).toHaveLength(8);
      for (let i=0; i<5; i++) {
        expect(legs["shin"+i]).toHaveLength(8);
        expect(legs["foot"+i]).toHaveLength(6);
      }
      const all: Person["moves"] = read(kind + "/moves_" + body + ".json");
      expect(!!all.hide).toBe(kind === "unit_fighter" || kind === "unit_scout");
      expect(!!all.recover).toBe(monk);
      for (const clip of [all.idle, all.recover, ...Object.values(all.run), ...Object.values(all.hide ?? {})]) {
        if (!clip) continue;
        expect(!!clip.rows).toBe(staff || monk);
        for (const view of views) {
          expect(clip.v[view]).toHaveLength(20 * clip.frames);
          if (clip.rows) expect(clip.rows[view]).toHaveLength(28 * clip.frames);
        }
      }
      for (const set of [all.run, all.hide]) for (let n=1; n<=10; n++) {
        if (!set) continue;
        const clip = set[n];
        for (const view of views) expect(clip.v[view]).toHaveLength(20 * clip.frames);
        expect(clip.at).toHaveLength(clip.frames);
        expect(clip.at?.at(-1)).toBe(n * 1000);
        expect(clip.top).toHaveLength(clip.frames);
      }
    }
  }
});

test("look selection keeps allies stable and uses free looks for enemies", () => {
  const other = { ...fighter, id: "new", rosterRef: "unit_fighter_speed" };
  const enemies = ["a","b","c","d"].map(id => ({ ...enemy, id, face: 0 }));
  const looks = chooseLooks(pack, [fighter, ...enemies]);
  expect(looks.get("fighter")).toEqual(chooseLooks(pack,[other,fighter]).get("fighter"));
  expect(new Set([...looks.values()].slice(0,4).map(l => l.look.id)).size).toBe(4);
  expect(chooseLooks(pack,[other]).size).toBe(1);
  for (const change of [{ weapon: {id:"bow"} }, { mounted:true }, { promotedLetters:"KN" },
    { defeated:true }, { wild:true }, { creature:true }, { companion:{} }, { form:{} }]) {
    expect(chooseLooks(pack,[{ ...fighter, ...change } as BattleUnit]).size).toBe(0);
  }
});

test("ambush waits for revealed units, deduplicates files and ignores late completion after disposal", async () => {
  const files: string[] = [];
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("fetch", async (url: string) => {
    files.push(url);
    return { ok: true, blob: async () => new Blob(), json: () => read(url.slice("/art/units/".length)) };
  });
  vi.stubGlobal("createImageBitmap", async () => ({}));
  const stage = new SpriteStage();
  const before = { ...state, units: [fighter] };
  stage.sync(false, before);
  expect(files).toEqual([]);
  stage.sync(true, before);
  await vi.waitFor(() => expect(stage.person(fighter)).toBeDefined());
  const { look } = stage.person(fighter)!;
  expect(files.sort()).toEqual([
    "/art/units/index.json",
    `/art/units/unit_fighter/legs_${look.body}.webp`,
    `/art/units/unit_fighter/look_${look.id}.webp`,
    `/art/units/unit_fighter/moves_${look.body}.json`,
  ]);
  expect(stage.person(enemy)).toBeUndefined();
  stage.sync(true, { ...state, units: [fighter,enemy] });
  await vi.waitFor(() => expect(stage.person(enemy)).toBeDefined());
  expect(files.filter(f => f.includes("look_"))).toHaveLength(2);
  expect(new Set(files).size).toBe(files.length);
  expect(stage.due(100, 1)).toBe(true);
  expect(stage.due(174, 1)).toBe(false);
  expect(stage.due(175, 1)).toBe(true);
  stage.due(200, 0);
  expect(stage.due(300, 0)).toBe(false);
  stage.sync(true, state);
  stage.dispose();
  await Promise.resolve();
  expect(stage.due(400, 1)).toBe(false);
});

test("a missing sheet or a failed bitmap leaves only the affected scouts as tokens", async () => {
  // Start with an empty sheet cache, independent of looks loaded by other tests.
  vi.resetModules();
  const { SpriteStage } = await import("../src/engine/scene/spriteStage");
  const scouts = ["missing", "invalid", "ready"].map(id => ({
    ...enemy, id, rosterRef: "unit_scout", weapon: undefined,
  }));
  const looks = chooseLooks(pack, scouts);
  const sheet = (id: string) => `/art/units/unit_scout/look_${looks.get(id)!.look.id}.webp`;
  const decoded: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => ({
    ok: url !== sheet("missing"),
    blob: async () => new Blob([url]),
    json: () => read(url.slice("/art/units/".length)),
  }));
  vi.stubGlobal("createImageBitmap", async (blob: Blob) => {
    const url = await blob.text();
    decoded.push(url);
    if (url === sheet("invalid")) throw Error("Invalid bitmap");
    return {};
  });
  const stage = new SpriteStage();
  stage.sync(true, { ...state, units: scouts });
  await vi.waitFor(() => expect(stage.person(scouts[2])).toBeDefined());
  expect(decoded).not.toContain(sheet("missing"));
  expect(decoded).toContain(sheet("invalid"));
  expect(stage.person(scouts[0])).toBeUndefined();
  expect(stage.person(scouts[1])).toBeUndefined();
});

test("clip endpoints, idle wrap, discrete layers and feet", () => {
  const clip = moves.run[2], view = "front_r";
  expect(blend(clip,view,0).frame).toEqual(clip.v[view].slice(0,20));
  expect(blend(clip,view,1).frame).toEqual(clip.v[view].slice(-20));
  expect(blend(moves.idle,view,1,true)).toEqual(blend(moves.idle,view,0,true));
  for (let i=0; i<clip.frames-1; i++) for (const fraction of [.4,.6]) {
    const { frame } = blend(clip, view, (i+fraction)/(clip.frames-1));
    for (const j of [3,10,18]) expect(frame[j]).toBe(clip.v[view][20*(i+Math.round(fraction))+j]);
  }
});

class TestView extends SpriteView {
  square(unit: BattleUnit) { return this.standing.get(unit.id) ?? unit; }
}
const scene = { diamond: camera, sprites: { person: () => ({ moves, kind:"unit_fighter" }) } } as unknown as Phaser.Scene;

test("walking depth follows the nearest square as the figure passes behind another unit", async () => {
  const view = new TestView(scene,{ ...state, units:[fighter,enemy] },1);
  const path = [4,3,2,1].map(row => ({ row, column:4 }));
  view.tick(10);
  const done = view.walk(fighter,path,false);
  view.tick(10 + moves.run[3].ms * .9);
  expect(depthOrder([enemy,fighter],camera,u => view.square(u))).toEqual([fighter,enemy]);
  view.tick(10 + moves.run[3].ms);
  await done;
  expect(view.square(fighter)).toEqual(path.at(-1));
  const long = Array.from({ length:13 }, (_, column) => ({ row:0,column }));
  expect(pathPosition(long,moves.run[10],1).column).toBe(12);
  expect(pathPosition(long,moves.run[10],-.01).column).toBe(0);
});

test.each(["up","right","down","left"] as const)("Sweep to the %s cuts left to right", facing => {
  const user = { ...fighter, facing };
  const tiles = frontTiles(user);
  const ordered = sweepHits(user, tiles.slice().reverse());
  expect(ordered.map(h => h.ms)).toEqual([402,486,570]);
  expect(ordered.map(h => h.tile)).toEqual(facing === "up" || facing === "right" ? tiles : tiles.reverse());
});

test("Sweep skips empty tiles and stops at cancellation", async () => {
  const user = { ...fighter, facing:"up" as const };
  const before = { ...state, units:[user,enemy], selectedUnitId:user.id };
  const after = castArea(before,user.id,"sweep",enemy);
  const event = after.log.at(-1)!;
  expect(event.type).toBe("cast");
  const view = new TestView(scene,before,1);
  const numbers = vi.spyOn(view,"numbers").mockImplementation(() => {});
  view.tick(1);
  const done = playClip(view, { user, event, tiles:frontTiles(user),
    presentation:{ pose:"strike", effects:[{ type:"arc", color:"steel" }] } },before,after,() => false);
  view.tick(420);
  expect(numbers).not.toHaveBeenCalled();
  view.tick(500);
  expect(numbers).toHaveBeenCalledOnce();
  view.cancel();
  await done;
  const next = new TestView(scene,before,1);
  next.tick(1);
  const hit = vi.fn(async (_tile: Tile) => {});
  const sweep = next.sweep(user,frontTiles(user),hit);
  next.tick(420);
  next.cancel();
  next.tick(1200);
  await sweep;
  expect(hit).toHaveBeenCalledOnce();
});

test("sprites default off, survive reload, and appear only in Diamonds", () => {
  const data = new Map<string,string>();
  vi.stubGlobal("local" + "Storage", { getItem:(k:string) => data.get(k), setItem:(k:string,v:string) => data.set(k,v) });
  expect(readSprites()).toBe(false);
  saveSprites(true);
  expect(readSprites()).toBe(true);
  expect(data.get("legendsmith:sprites")).toBe("on");
  const setting = {enabled:true,toggle:vi.fn()};
  const menu = (diamonds:boolean) => renderToStaticMarkup(<BattleMenu settings={{
    reduced:false,motion:"normal",choose:vi.fn(),sprites:setting,pad:setting,reach:setting
  }} view={{diamonds,turn:0,rotate:vi.fn(),choose:vi.fn()}} pause={vi.fn()} outcome={null} />);
  expect(menu(false)).not.toContain("Sprites (test)");
  expect(menu(true)).toContain("Sprites (test)");
  vi.stubGlobal("local" + "Storage", undefined);
  saveSprites(true);
  expect(readSprites()).toBe(false);
});
