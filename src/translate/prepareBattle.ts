import { fieldMembers, type FieldParty } from "./storyField";
import { scaledBattle, type ScaledBattle } from "./fixedBattle";
import { equipItems } from "../engine/core/carriedItems";
import { createBattleState } from "../engine/core/battleState";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { loadBattle } from "./battleIndex";
import { loadRegistries } from "./registries";

export function prepareBattle(id: string, mode?: "standalone" | "story", size?: number, level?: number, lineup?: FieldParty) {
  const battle = loadBattle(id, "standalone");
  if (!battle) return null;
  const { title, result } = battle;
  if (!result.ok) return { title, initialState: null, messages: result.errors };

  if (mode === "story" && (result.config.schema_version !== "1.4" || battle.retired)) {
    return { title, initialState: null, messages: [`${title} is not ready for stories yet.`] };
  }

  if (result.config.schema_version === "1.4" && battle.party && battle.level && battle.stash && battle.defeat_rule !== "death") {
    const scaled: ScaledBattle = { config: result.config, stash: mode === "story" ? lineup?.stash ?? [] : battle.stash, defeat_rule: battle.defeat_rule ?? "fainted" };
    const party = { max: size ?? battle.party.max };
    const base = scaledBattle(scaled, level ?? battle.level, party.max);
    const initialState = base && lineup ? fieldMembers(base, lineup) : base;
    return { title, initialState, messages: initialState ? result.warnings : ["No free square for a beast."],
      deployment: result.config.deployment, party, scaled };
  }
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) {
    return { title, initialState: null, messages: [placement.error, ...result.warnings] };
  }
  const initialState = createBattleState(result.config, placement.positions, loadRegistries().roster, {
    enemy_ai: battle.enemy_ai, defeat_rule: battle.defeat_rule, second_hit: mode !== "story" && battle.second_hit,
  }, battle.bag);
  const messages = result.warnings.length
    ? [`Battle config OK: ${initialState.units.length} units`, ...result.warnings] : [];
  const party = mode !== "story" ? battle.party : undefined;
  if (party && battle.stash) {
    initialState.stash = battle.stash;
    initialState.units = equipItems(initialState.units, battle.stash);
  }
  if (party) {
    initialState.units = initialState.units.map(unit => unit.faction === "enemy" && !unit.name.startsWith("Enemy ")
      ? { ...unit, name: "Enemy " + unit.name } : unit);
  }
  return { title, initialState, messages, deployment: result.config.deployment, party };
}

export type PreparedBattle = NonNullable<ReturnType<typeof prepareBattle>>;
