import Link from "next/link";
import StandalonePrepare from "../../../components/StandalonePrepare";
import FormationScreen from "../../../components/FormationScreen";
import { screenBattle } from "../../../components/screenBattle";
import { playableBattles } from "../../../src/translate/battleIndex";
import { prepareBattle } from "../../../src/translate/prepareBattle";

export function generateStaticParams() {
  return playableBattles().map(({ id }) => ({ id }));
}

export default async function BattlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const battle = playableBattles().some(entry => entry.id === id) && prepareBattle(id, "standalone");
  if (!battle) {
    return (
      <main className="picker">
        <h1>Battle not found</h1>
        <Link href="/battle">Battles</Link>
      </main>
    );
  }

  const screen = screenBattle(id, battle);
  if (battle.party && screen.initialState) {
    return <StandalonePrepare key={id} id={id} screen={screen} max={battle.party.max} />;
  }
  return <FormationScreen key={id} {...screen} />;
}
