import { z } from "zod";
import data from "../../data/weapons.json";

const gear = {
  id: z.string().regex(/^[a-z][a-z_]*$/),
  name: z.string().trim().min(1),
  move_penalty: z.int().nonnegative().optional(),
};

export const weaponsSchema = z.strictObject({
  schema_version: z.literal("1.4"),
  equipment: z.array(z.strictObject(gear)),
  weapons: z.array(z.strictObject({
    ...gear,
    note: z.string().trim().min(1),
    range: z.int().positive(),
    attack_type: z.enum(["physical", "magic"]),
    contact: z.enum(["melee", "ranged"]),
    pattern: z.enum(["single", "line"]),
  })).min(1),
}).refine(({ weapons, equipment }) => {
  const all = [...weapons, ...equipment];
  return new Set(all.map(g => g.id)).size === all.length;
}, "Duplicate gear id");

export const weaponRegistry = weaponsSchema.parse(data);
export type Weapon = typeof weaponRegistry.weapons[number];
export const weaponsById = new Map(weaponRegistry.weapons.map(w => [w.id, w]));
export const equipmentById = new Map(weaponRegistry.equipment.map(e => [e.id, e]));
const distinct = (ids: string[]) => new Set(ids).size === ids.length;
export const equipmentList = z.array(z.string().refine(id => equipmentById.has(id))).min(1).refine(distinct);
export const gearList = z.array(z.string().refine(id => weaponsById.has(id) || equipmentById.has(id)))
  .min(1).refine(distinct);
export const weaponId = z.string().refine(id => weaponsById.has(id), "Unknown weapon");
export const weaponList = z.array(weaponId).min(1).refine(distinct, "Duplicate weapon");

export function equipped(base: string[], extra?: string[], chosen?: string) {
  const valid = extra && chosen && (base.includes(chosen) || extra.includes(chosen));
  const id = valid ? chosen : extra?.[0] ?? base[0];
  return weaponsById.get(id)!;
}

export function equippedMove(base: number, weapon?: Weapon, equipment: string[] = []) {
  const penalty = equipment.reduce((sum, id) => sum + (equipmentById.get(id)?.move_penalty ?? 0), weapon?.move_penalty ?? 0);
  return Math.max(1, base - penalty);
}
