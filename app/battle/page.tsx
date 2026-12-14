import Link from "next/link";
import { loadBattleIndex } from "../../src/translate/battleIndex";

export default function BattlePicker() {
  return (
    <main className="picker">
      <header>
        <Link href="/">Home</Link>
        <h1>Battles</h1>
      </header>
      <nav aria-label="Choose a battle">
        {loadBattleIndex().map(battle => (
          <Link key={battle.id} href={`/battle/${battle.id}`}>
            <strong>{battle.title}</strong>
            <span>{battle.description}</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
