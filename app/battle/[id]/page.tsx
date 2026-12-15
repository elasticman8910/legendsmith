import Link from "next/link";
import BattlePlay from "../../../components/BattlePlay";
import { createBattleState } from "../../../src/engine/core/battleState";
import { GRID, placeUnits } from "../../../src/engine/core/placeUnits";
import { loadBattle, loadBattleIndex } from "../../../src/translate/battleIndex";
import { loadRegistries } from "../../../src/translate/registries";

export function generateStaticParams() {
  return loadBattleIndex().map(({ id }) => ({ id }));
}

export default async function BattlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const battle = loadBattle(id);
  if (!battle) {
    return (
      <main className="picker">
        <h1>Battle not found</h1>
        <Link href="/battle">Battles</Link>
      </main>
    );
  }

  const { title, result } = battle;
  if (!result.ok) {
    return <BattlePlay title={title} initialState={null} messages={result.errors} />;
  }

  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) {
    return <BattlePlay title={title} initialState={null} messages={[placement.error, ...result.warnings]} />;
  }

  const state = createBattleState(result.config, placement.positions, loadRegistries().roster);
  const messages = result.warnings.length ? [`Battle config OK: ${state.units.length} units`, ...result.warnings] : [];
  return <BattlePlay key={id} title={title} initialState={state} messages={messages} />;
}
