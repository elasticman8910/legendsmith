import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { PeoplePack } from "../src/art/people";
import { expressions, parseLook, personClass, personClasses } from "../src/art/peopleLook";
import { bodySlices, dye, skinGain, tone } from "../src/art/peoplePaint";

const root = "public/art/people/";
const pack: PeoplePack = JSON.parse(readFileSync(root + "index.json", "utf8"));
const areas = (file: string) => file.replace(".webp", "_areas.webp");

test("the pack has every body, face, hairstyle and expression, and every file it names", () => {
  expect(pack.version).toBe(1);
  expect(pack.expressions).toEqual([...expressions]);
  for (const sex of ["m", "f"] as const) {
    const half = pack[sex];
    expect(Object.keys(half.bodies).sort()).toEqual([...personClasses].sort());
    for (const body of Object.values(half.bodies)) {
      expect(existsSync(root + body.file)).toBe(true);
      expect(existsSync(root + areas(body.file))).toBe(true);
    }
    for (let number = 1; number <= 12; number++) {
      const face = half.faces[String(number)];
      const hair = half.hair[String(number)];
      expect(existsSync(root + face.file)).toBe(true);
      expect(existsSync(root + areas(face.file))).toBe(true);
      if (face.beard) expect(existsSync(root + face.beard.file)).toBe(true);
      for (const name of expressions.filter(name => name !== "neutral")) {
        const layer = face.expr![name];
        expect(existsSync(root + layer.file)).toBe(true);
        expect(existsSync(root + areas(layer.file))).toBe(true);
      }
      for (const layer of [hair.front, hair.back, hair.shade]) {
        if (layer) expect(existsSync(root + layer.file)).toBe(true);
      }
    }
  }
});

test("the saved line gives sex, hair, face and colours, and a wrong line gives nothing", () => {
  expect(parseLook("v1.m.h2.c7.e11.i1.n4.s4")).toEqual({ sex: "m", hair: 2, face: 11, hairColour: "c7", eyes: "i1", skin: "s4" });
  expect(parseLook("v1.f.h13.c1.e1.i1.n1.s1")).toBeNull();
  expect(parseLook("v1.f.h1.c9.e1.i1.n1.s1")).toBeNull();
  expect(parseLook("v2.f.h1.c1.e1.i1.n1.s1")).toBeNull();
});

test("a unit wears the costume of its starting class", () => {
  expect(personClass("unit_fighter")).toBe("fighter");
  expect(personClass("unit_guard_hp")).toBe("guard");
  expect(personClass("unit_class_mage")).toBe("mage");
  expect(personClass("unit_mage_speed")).toBe("mage");
  expect(personClass("unit_acolyte_magic")).toBe("acolyte");
  expect(personClass("unit_monk_defense")).toBe("monk");
  expect(personClass("unit_bandit_brute")).toBeNull();
});

test("dyeing keeps the shading: the reference brightness gets the colour itself", () => {
  const grey = [100, 100, 100, 255];
  dye(grey, 0, [200, 100, 50], 100, 0.3, 1);
  expect(grey.slice(0, 3)).toEqual([200, 100, 50]);
  const dark = [50, 50, 50, 255];
  dye(dark, 0, [200, 100, 50], 100, 0.3, 1);
  expect(dark[0]).toBeCloseTo(200 * Math.pow(0.5, 0.95), 5);
  const bright = [200, 200, 200, 255];
  dye(bright, 0, [200, 100, 50], 100, 0.3, 1);
  expect(bright[1]).toBeCloseTo(100 + (240 - 100) * 0.3, 5);
  const half = [100, 100, 100, 255];
  dye(half, 0, [200, 100, 50], 100, 0.3, 0.5);
  expect(half.slice(0, 3)).toEqual([150, 100, 75]);
});

test("a skin tint leaves dark lines alone and follows the face", () => {
  const lit = [200, 160, 140, 255];
  tone(lit, 0, [1, 1, 1], [0.5, 0.5, 0.5], [1, 1, 1], 1);
  expect(lit.slice(0, 3)).toEqual([100, 80, 70]);
  const line = [0, 0, 0, 255];
  tone(line, 0, [1, 1, 1], [0.5, 0.5, 0.5], [1, 1, 1], 1);
  expect(line.slice(0, 3)).toEqual([0, 0, 0]);
  expect(skinGain([100, 100, 100], [200, 100, 50])).toEqual([0.72, 1, 1.3]);
});

test("a medium, standard body is one piece; a tall, wide one keeps the head and grows below the chin", () => {
  expect(bodySlices(1152, 2040, 576, 400, 1, 1)).toHaveLength(1);
  const slices = bodySlices(1152, 2040, 576, 400, 1.06, 1.13);
  expect(slices[0]).toEqual({ fromY: 0, fromHeight: 400, toX: 0, toY: 0, toWidth: 1152, toHeight: 400 });
  const last = slices[slices.length - 1];
  expect(last.fromY + last.fromHeight).toBe(2040);
  expect(last.toWidth).toBeCloseTo(1152 * 1.13, 5);
  expect(last.toX).toBeCloseTo(576 - 576 * 1.13, 5);
  expect(last.toY).toBeCloseTo(400 + (last.fromY - 400) * 1.06, 5);
  let covered = 0;
  for (const slice of slices) {
    expect(slice.fromY).toBe(covered);
    covered += slice.fromHeight;
  }
});
