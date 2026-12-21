import { z } from "zod";

const color = z.enum(["fire", "heal", "steel", "shadow", "arcane", "gold"]);
const effect = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("projectile"), color, style: z.enum(["arrow", "bolt", "orb"]) }),
  z.strictObject({ type: z.literal("burst"), color }),
  z.strictObject({ type: z.literal("pulse"), color, on: z.enum(["user", "target", "group"]) }),
  z.strictObject({ type: z.literal("arc"), color }),
  z.strictObject({ type: z.literal("shake"), style: z.enum(["light", "strong"]) }),
  z.strictObject({ type: z.literal("shove") }),
]);
const sequence = z.array(effect).min(1).max(6);
export const presentationSchema = z.strictObject({
  pose: z.enum(["strike", "cast", "guard"]),
  effects: sequence,
  release: sequence.optional(),
});
export type Presentation = z.infer<typeof presentationSchema>;
export type Effect = z.infer<typeof effect>;
export type Color = z.infer<typeof color>;
export const fallback: Presentation = {
  pose: "cast", effects: [{ type: "pulse", color: "gold", on: "user" }],
};
