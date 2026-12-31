import { z } from "zod";
import data from "../../data/enemy_ai.json";

const n = z.number().nonnegative();
export const enemyWeights = z.strictObject({
  schema_version: z.literal("1.4"),
  beasts: z.strictObject({ howlAllies: z.int().positive(), roarEnemies: z.int().positive(), broodReach: z.int().positive() }),
  damage: n, down: n, friendlyDamage: n, friendlyDown: n,
  status: z.strictObject({
    interrupt: n, silencePhases: n, pinned: n, sunderedUntil: n,
    hexedUntil: n, challenged: n, chill: n, dazzled: n, blinded: n, bleed: n, other: n,
  }),
  heal: n, revive: n, protection: n, cost: n, exposure: n, lethal: n, countdown: n,
  summon: n, form: n,
  setup: z.record(z.string(), n),
  retreatBelow: z.number().min(0).max(1),
  engagement: z.array(z.strictObject({ caution: n, setup: n, advance: n, lead: z.boolean() })).length(3),
  position: z.strictObject({
    edge: n,
    frontAdvance: n, escort: n, behind: n, atRange: n, patient: n, advance: n,
    overextend: n, lead: n,
  }),
  band: z.strictObject({ fraction: n, minimum: n, rankPower: z.number().positive() }),
}).parse(data);
