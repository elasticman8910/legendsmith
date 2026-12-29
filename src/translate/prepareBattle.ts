import { fixedBattle } from "./fixedBattle";
import { equipItems } from "../engine/core/carriedItems";
import { createBattleState } from "../engine/core/battleState";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { loadBattle } from "./battleIndex";
import { loadRegistries } from "./registries";

export function prepareBattle(id: string, mode: "standalone" | "story" = "standalone") {
  const battle = loadBattle(id);
  if (!battle) return null;
  const { title, result } = battle;
  if (!result.ok) return { title, initialState: null, messages: result.errors };

  if (mode === "story" && battle.level) {
    return { title, initialState: null, messages: [`${title} is not ready for stories yet.`] };
  }

  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) {
    return { title, initialState: null, messages: [placement.error, ...result.warnings] };
  }
  const initialState = createBattleState(result.config, placement.positions, loadRegistries().roster, {
    enemy_ai: battle.enemy_ai, defeat_rule: battle.defeat_rule, second_hit: mode === "standalone" && battle.second_hit,
  }, battle.bag);
  const messages = result.warnings.length
    ? [`Battle config OK: ${initialState.units.length} units`, ...result.warnings] : [];
  const party = mode === "standalone" ? battle.party : undefined;
  if (party && battle.stash) {
    initialState.stash = battle.stash;
    initialState.units = equipItems(initialState.units, battle.stash);
  }
  if (battle.level && result.config.schema_version === "1.3") {
    const prepared = fixedBattle(initialState, result.config.units, battle.level);
    return { title, initialState: prepared, messages: prepared ? messages : ["No free square for a beast."],
      deployment: result.config.deployment, party };
  }
  if (party) {
    initialState.units = initialState.units.map(unit => unit.faction === "enemy" && !unit.name.startsWith("Enemy ")
      ? { ...unit, name: "Enemy " + unit.name } : unit);
  }
  return { title, initialState, messages, deployment: result.config.deployment, party };
}

export type PreparedBattle = NonNullable<ReturnType<typeof prepareBattle>>;
