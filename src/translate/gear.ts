import { z } from "zod";
import data from "../../data/gear.json";
import type { Stat } from "../engine/core/focus";

const grade = z.enum(["sturdy", "fine", "superior", "exquisite", "master"]);
const accessory = z.strictObject({ kind: z.enum(["power", "guard", "vigor", "swift"]), grade });
export const gearSchema = z.strictObject({
  weapon: grade.optional(),
  armor: z.strictObject({ grade, element: z.enum(["fire","ice","lightning"]).optional() }).optional(),
  accessories: z.array(accessory).max(2).refine(list =>
    new Set(list.map(piece => piece.kind)).size === list.length, "Choose different accessories.").optional(),
});
export type Gear = z.infer<typeof gearSchema>;
export type Gains = Partial<Record<Stat, number>>;

const positive = z.number().positive();
const rules = z.strictObject({
  points: z.record(grade, positive),
  accessoryFactor: positive, vigorHp: positive, swiftFactor: positive,
  elementArmorFactor: positive, growthDivisor: positive,
  enemy: z.strictObject({
    enabled: z.boolean(),
    accessoryLag: z.int().nonnegative(),
    bands: z.array(z.strictObject({ from: z.int().min(1).max(40), grade }))
      .refine(rows => rows.every((row,i) => !i || row.from > rows[i-1].from)),
  }),
}).parse(data);

export function gearPieces(gear: Gear, level: number, weapon?: string) {
  const growth = 1 + (level - 1) / rules.growthDivisor;
  const offense = weapon === "staff" ? "magic" : "attack";
  const pieces: { grade: z.infer<typeof grade>; kind: string; element?: string; gains: Gains }[] = [];
  if (gear.weapon) pieces.push({ grade: gear.weapon, kind: "weapon",
    gains: { [offense]: rules.points[gear.weapon] * growth } });
  if (gear.armor) {
    const { grade, element } = gear.armor;
    const amount = rules.points[grade] * (element ? rules.elementArmorFactor : 1) * growth;
    pieces.push({ grade, kind: "armor", element, gains: { defense: amount, resistance: amount } });
  }
  for (const { grade, kind } of gear.accessories ?? []) {
    const amount = rules.points[grade] * rules.accessoryFactor * growth;
    const gains = kind === "power" ? { [offense]: amount }
      : kind === "guard" ? { defense: amount, resistance: amount }
      : kind === "vigor" ? { hp: amount * rules.vigorHp }
      : { speed: amount * rules.swiftFactor };
    pieces.push({ grade, kind, gains });
  }
  return pieces;
}

export function gearGains(gear: Gear, level: number, weapon?: string) {
  const total: Gains = {};
  for (const { gains } of gearPieces(gear, level, weapon)) {
    for (const stat of Object.keys(gains) as Stat[]) total[stat] = (total[stat] ?? 0) + gains[stat]!;
  }
  return total;
}

export function enemyGear(rank: number): Gear | undefined {
  const { enabled, bands, accessoryLag } = rules.enemy;
  if (!enabled) return;
  const index = bands.findLastIndex(band => rank >= band.from);
  if (index < 0) return;
  const { from, grade } = bands[index];
  const gear: Gear = { weapon: grade, armor: { grade } };
  const accessoryGrade = rank < from + accessoryLag ? bands[index - 1]?.grade : grade;
  if (accessoryGrade) gear.accessories = [{ kind: "power", grade: accessoryGrade }, { kind: "vigor", grade: accessoryGrade }];
  return gear;
}
