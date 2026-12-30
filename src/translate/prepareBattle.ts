import { nameUnits } from "./unitNames";
import { buildEncounter, type Encounter, type Naming } from "./encounter";
import { fieldMembers, type FieldParty } from "./storyField";
import { scaledBattle, type ScaledBattle } from "./fixedBattle";
import { equipItems } from "../engine/core/carriedItems";
import { createBattleState } from "../engine/core/battleState";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { loadBattle } from "./battleIndex";
import { loadRegistries } from "./registries";

function prepareScaled(title: string, scaled: ScaledBattle, level: number, size: number, lineup?: FieldParty, warnings: string[] = [], shift = 0) {
  const base = scaledBattle(scaled, level, size, shift);
  const initialState = base && lineup ? fieldMembers(base, lineup) : base;
  return { title, initialState, messages: initialState ? warnings : ["No free square for a beast."],
    deployment: scaled.config.deployment, party: { max: size }, scaled };
}

export function prepareBattle(id: string | Encounter, mode?: "standalone" | "story", size?: number,
  level?: number, lineup?: FieldParty, naming?: Naming, shift = 0): PreparedBattle | null {
  if (typeof id !== "string") {
    if (mode !== "story" || !level) return null;
    const scaled = buildEncounter(id, level, size ?? 4, naming?.seed ?? id.title, naming?.characters);
    return { ...prepareScaled(id.title, { ...scaled, stash: lineup?.stash ?? [] }, level, size ?? 4, lineup, [], shift),
      description: id.description };
  }
  const battle = loadBattle(id);
  if (!battle) return null;
  const { title, result } = battle;
  if (!result.ok) return { title, initialState: null, messages: result.errors };

  if (mode === "story" && (result.config.schema_version !== "1.4" || battle.retired)) {
    return { title, initialState: null, messages: [`${title} is not ready for stories yet.`] };
  }

  if (result.config.schema_version === "1.4" && battle.party && battle.level && battle.stash) {
    const scaled: ScaledBattle = { config: result.config, seed: id, characters: naming?.characters, stash: mode === "story" ? lineup?.stash ?? [] : battle.stash };
    return { ...prepareScaled(title, scaled, level ?? battle.level, size ?? battle.party.max, lineup, result.warnings, shift) };
  }
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) {
    return { title, initialState: null, messages: [placement.error, ...result.warnings] };
  }
  const initialState = createBattleState(result.config, placement.positions, loadRegistries().roster, {
    enemy_ai: battle.enemy_ai, defeat_rule: battle.defeat_rule ?? "downed", second_hit: mode !== "story" && battle.second_hit,
  }, battle.bag);
  const messages = result.warnings.length
    ? [`Battle config OK: ${initialState.units.length} units`, ...result.warnings] : [];
  const party = mode !== "story" ? battle.party : undefined;
  if (party && battle.stash) {
    initialState.stash = battle.stash;
    initialState.units = equipItems(initialState.units, battle.stash);
  }
  initialState.units = nameUnits(initialState.units, { seed: id });
  return { title, initialState, messages, deployment: result.config.deployment, party };
}

export type PreparedBattle = {
  title: string; description?: string; messages: string[]; initialState: ReturnType<typeof createBattleState> | null;
  scaled?: ScaledBattle; deployment?: ScaledBattle["config"]["deployment"]; party?: { max: number };
};
