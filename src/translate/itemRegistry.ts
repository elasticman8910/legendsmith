import { z } from "zod";
import data from "../../data/items_registry.json";
import { supportEffect } from "./skillRegistry";

const line = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const item = z.strictObject({
  id: line, name: line, description: line, range: z.int().nonnegative(), effect: supportEffect.or(z.strictObject({ type: z.literal("dispel") })).or(
    z.strictObject({ type: z.literal("heal"), fraction: z.number().positive().max(1) })),
}).refine(i => i.range > 0 || i.effect.type === "heal", "Only healing can have range zero");

function unique(list: { id: string }[]) {
  return new Set(list.map(i => i.id)).size === list.length;
}

export type Item = z.infer<typeof item>;
export const itemsSchema = z.strictObject({
  schema_version: z.enum(["1.1","1.2"]),
  items: z.array(item).min(1).refine(unique, "Item ids must be unique"),
});
export const itemsById = new Map(itemsSchema.parse(data).items.map(i => [i.id, i]));

export const stackSchema = z.strictObject({
  id: line.refine(id => itemsById.has(id), "Unknown item"),
  count: z.int().min(1).max(99),
});
export const bagSchema = z.array(stackSchema).refine(unique, "Use one count per item");
export type Bag = z.infer<typeof bagSchema>;
