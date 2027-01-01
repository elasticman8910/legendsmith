import { storytellers, type StorytellerId } from "../src/story/storytellers";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "./BattleIcon";
import "../app/story/[id]/notes/notes.css";

const options = {
  easy: "Nobody dies. A unit that goes down gets back up after the fight. If you lose a fight, everyone recovers and the story carries on from the loss.",
  standard: "A unit that stays down for 3 of its turns dies and is gone from the story. If you lose a fight, you try it again or go back to before it. A unit that ends a fight badly hurt misses the next one or two.",
};

export default function StoryStart({ title, begin }: { title: string; begin: (mode: keyof typeof options, storyteller: StorytellerId) => void }) {
  const [difficulty, showDifficulty] = useState(false);
  const [chosen, choose] = useState<StorytellerId>("dawn");
  const [mode, setMode] = useState<keyof typeof options>("standard");
  return <main className="reader story-start">
    <header>
      <Link href="/story"><Icon name="back" />Stories</Link>
      <h1>{title}</h1>
      <div className="turn">Before you begin</div>
    </header>
    {!difficulty ? <>
      <section className="voices">
        <h2>Who tells your story</h2>
        {storytellers.map(({ id, name, title, description }) => (
          <label key={id} className="panel">
            <input type="radio" name="storyteller" checked={chosen === id} onChange={() => choose(id)} />
            <span className="voice-ring" aria-hidden="true">{name[0]}</span>
            <span><strong>{name}</strong> <em>{title}</em><br />{description}</span>
          </label>
        ))}
        <p>Sets the voice of your private chat only.</p>
      </section>
      <div className="actions"><button className="primary" onClick={() => showDifficulty(true)}>Next</button></div>
    </> : <>
      <section>
        <h2>When a unit goes down</h2>
        {(["easy", "standard"] as const).map(value => (
          <label key={value} className="panel">
            <input type="radio" name="mode" checked={mode === value} onChange={() => setMode(value)} />
            <span><strong>{value === "easy" ? "Easy" : "Standard"}</strong>{options[value]}</span>
          </label>
        ))}
        <p>You can change this once during the story.</p>
      </section>
      <div className="actions">
        <button onClick={() => showDifficulty(false)}>Back</button>
        <button className="primary" onClick={() => begin(mode, chosen)}>Begin the story</button>
      </div>
    </>}
  </main>;
}
