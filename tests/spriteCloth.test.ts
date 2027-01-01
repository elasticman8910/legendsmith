import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { bend } from "../src/engine/scene/spriteCloth";
import { blend, chooseLooks, views, type Pack, type Person } from "../src/engine/scene/spriteLibrary";
import { prepareBattle } from "../src/translate/prepareBattle";

const read = (name: string) => JSON.parse(readFileSync("public/art/units/" + name + ".json", "utf8"));
const pack: Pack = read("index");

test("only the six starters and their roster variants use the pack", () => {
  const unit = prepareBattle("the-proving-ground")!.initialState!.units[0];
  const variants = ["unit_fighter_speed","unit_scout_attack","unit_guard_hp","unit_mage_speed","unit_acolyte_magic","unit_monk_defense"];
  const ids = [...Object.keys(pack.classes), ...variants, "unit_mage", "unit_bandit_scout"];
  const looks = chooseLooks(pack, ids.map(id => ({ ...unit, id, rosterRef: id, weapon: undefined })));
  expect([...looks.keys()]).toEqual(ids.slice(0,12));
});

test("cloth blends within a body and switches at halfway across bodies", () => {
  const moves: Person["moves"] = read("unit_class_mage/moves_f");
  const clip = moves.run[3];
  const track = clip.rows!.back_r;
  for (let i = 0; i < clip.frames - 1; i++) for (const t of [.25, .75]) {
    const { rows, running } = blend(clip, "back_r", (i+t)/(clip.frames-1));
    const mix = clip.top![i] === clip.top![i+1] ? t : Math.round(t);
    expect(running).toBe(clip.top![i+Math.round(t)] === "r");
    for (let k = 0; k < 28; k++) {
      const j = i*28+k;
      expect(rows![k]).toBeCloseTo((track[j]*(1-mix)+track[j+28]*mix)/10);
    }
  }
});

test("when the seven rows turn together each corner follows the hips exactly", () => {
  for (const { looks } of Object.values(pack.classes)) for (const look of looks) {
    for (const view of views) for (const pose of ["ready","run","recover"]) {
      const name = view+"_"+pose;
      const at = look.rows?.[name];
      if (!at) continue;
      const piece = look.pictures[name];
      const [, , w, h, ax, ay] = piece;
      const c = Math.cos(.41), s = Math.sin(.41);
      const point = (x: number, y: number) => [12 + x*c - y*s, -91 + x*s + y*c];
      const rows = at.flatMap(y => [...point(-50, y-ay), ...point(50, y-ay)]);
      const transforms: number[][] = [];
      const ctx = { save() {}, restore() {}, drawImage() {}, transform(...m: number[]) { transforms.push(m); } };
      bend(ctx as unknown as CanvasRenderingContext2D, {} as ImageBitmap, piece, at, rows);
      const cuts = [0,...at.filter(y => y>0 && y<h),h];
      expect(transforms).toHaveLength(cuts.length-1);
      for (const y of [0,h]) for (const x of [0,w]) {
        const [a,b,d,e,tx,ty] = transforms.at(y ? -1 : 0)!;
        const v = y ? y-cuts.at(-2)! : 0;
        const [px,py] = point(x-ax,y-ay);
        expect(tx+a*x+d*v).toBeCloseTo(px, 7);
        expect(ty+b*x+e*v).toBeCloseTo(py, 7);
      }
    }
  }
});
