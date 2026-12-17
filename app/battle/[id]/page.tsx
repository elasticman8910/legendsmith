import Link from "next/link";
import FormationScreen from "../../../components/FormationScreen";
import { screenBattle } from "../../../components/screenBattle";
import { loadBattleIndex } from "../../../src/translate/battleIndex";
import { prepareBattle } from "../../../src/translate/prepareBattle";

export function generateStaticParams() {
  return loadBattleIndex().map(({ id }) => ({ id }));
}

export default async function BattlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const battle = prepareBattle(id);
  if (!battle) {
    return (
      <main className="picker">
        <h1>Battle not found</h1>
        <Link href="/battle">Battles</Link>
      </main>
    );
  }

  return <FormationScreen key={id} {...screenBattle(id, battle)} />;
}
