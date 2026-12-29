import Link from "next/link";
import { useState } from "react";
import { Icon } from "./BattleIcon";

const options = {
  easy: "Nobody dies. A unit that goes down gets back up after the fight. If you lose a fight, everyone recovers and the story carries on from the loss.",
  standard: "A unit that stays down for 3 of its turns dies and is gone from the story. If you lose a fight, you try it again or go back to before it.",
};

export default function StoryStart({ title, begin }: { title: string; begin: (mode: keyof typeof options) => void }) {
  const [mode, setMode] = useState<keyof typeof options>("standard");
  return <main className="reader story-start">
    <header>
      <Link href="/story"><Icon name="back" />Stories</Link>
      <h1>{title}</h1>
      <div className="turn">Before you begin</div>
    </header>
    <section>
      <h2>When a unit goes down</h2>
      {(["easy", "standard"] as const).map(value => (
        <label key={value} className="panel">
          <input type="radio" name="mode" checked={mode === value} onChange={() => setMode(value)} />
          <span><strong>{value === "easy" ? "Easy" : "Standard"}</strong>{options[value]}</span>
        </label>
      ))}
      <p>You choose once. This cannot be changed during the story.</p>
    </section>
    <div className="actions"><button className="primary" onClick={() => begin(mode)}>Begin the story</button></div>
  </main>;
}
