// Only the original engine regressions use these four fixed encounters.
import { createBattleState } from "../../src/engine/core/battleState";
import { GRID, placeUnits } from "../../src/engine/core/placeUnits";
import { validateBattleConfig } from "../../src/translate/battleConfig";
import { loadBattle as current } from "../../src/translate/battleIndex";
import { prepareBattle as prepare, type PreparedBattle } from "../../src/translate/prepareBattle";
import { loadRegistries } from "../../src/translate/registries";
import skirmish from "./test_skirmish_legacy.json";
import pass from "./hold_the_pass_legacy.json";
import escort from "./protect_the_villager_legacy.json";
import circle from "./the_ember_circle_legacy.json";

export { skirmish };
const files = new Map<string, unknown>([
  ["bandit-ambush", skirmish], ["hold-the-pass", pass],
  ["protect-the-villager", escort], ["the-ember-circle", circle],
]);

export function loadBattle(id: string) {
  if (!files.has(id)) return current(id);
  return { result: validateBattleConfig(files.get(id)) };
}

export function prepareBattle(id: string, mode?: "standalone" | "story"): PreparedBattle | null {
  if (mode || !files.has(id)) return prepare(id, mode);
  const { result } = loadBattle(id)!;
  if (!result.ok) throw Error(result.errors.join(", "));
  const { config } = result;
  const placed = placeUnits(config, GRID.columns, GRID.rows);
  if (!placed.ok) throw Error(placed.error);
  const ember = id === "the-ember-circle";
  const initialState = createBattleState(config, placed.positions, loadRegistries().roster,
    { defeat_rule: ember ? "downed" : "fainted" }, ember ? [{ id: "healing_draught", count: 1 }] : []);
  return { party: undefined, title: current(id)!.title, initialState, deployment: config.deployment, messages: [] };
}

export async function revealAmbush(id: string) {
  return prepareBattle(id)!.initialState!.units;
}
