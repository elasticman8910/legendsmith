import { z } from "zod";
import data from "../../data/weapons.json";

export const weaponsSchema = z.strictObject({
  schema_version: z.literal("1.3"),
  weapons: z.array(z.strictObject({
    id: z.string().regex(/^[a-z][a-z_]*$/),
    name: z.string().trim().min(1),
    note: z.string().trim().min(1),
    range: z.int().positive(),
    attack_type: z.enum(["physical", "magic"]),
    contact: z.enum(["melee", "ranged"]),
    pattern: z.enum(["single", "line"]),
  })).min(1).refine(rows => new Set(rows.map(w => w.id)).size === rows.length, "Duplicate weapon"),
});

export const weaponRegistry = weaponsSchema.parse(data);
export type Weapon = typeof weaponRegistry.weapons[number];
export const weaponsById = new Map(weaponRegistry.weapons.map(w => [w.id, w]));
export const weaponId = z.string().refine(id => weaponsById.has(id), "Unknown weapon");
export const weaponList = z.array(weaponId).min(1).refine(ids => new Set(ids).size === ids.length, "Duplicate weapon");

export function equipped(base: string[], extra?: string[], chosen?: string) {
  const valid = extra && chosen && (base.includes(chosen) || extra.includes(chosen));
  const id = valid ? chosen : extra?.[0] ?? base[0];
  return weaponsById.get(id)!;
}
