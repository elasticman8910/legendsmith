"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./BattleIcon";
import type { Story, SavedStory } from "../src/story/schema";
import { loadStory, saveStory } from "../src/story/storage";
import {
  advance, choose, currentLine, currentScene, earlierLines, ending, startStory, visibleChoices,
} from "../src/story/reader";

function now() {
  return new Date().toISOString();
}

export default function StoryReader({ story }: { story: Story }) {
  const [progress, setProgress] = useState<SavedStory | null>(null);
  useEffect(() => {
    let active = true;
    loadStory(story).then(saved => {
      if (!active) return;
      const initial = saved ?? startStory(story, now());
      setProgress(initial);
      if (!saved) void saveStory(initial);
    });
    return () => { active = false; };
  }, [story]);

  function update(next: SavedStory) {
    setProgress(next);
    void saveStory(next);
  }

  function name(id: string) {
    return id === "char_player" ? "You" : story.characters.find(c => c.id === id)?.name;
  }

  if (!progress) return <main className="reader" aria-busy="true" />;
  const scene = currentScene(story, progress);
  const history = earlierLines(story, progress);
  const line = currentLine(story, progress);
  const choices = visibleChoices(story, progress);
  const end = ending(story, progress);

  return (
    <main className="reader">
      <header>
        <Link href="/story"><Icon name="back" />Stories</Link>
        <h1>{story.title}</h1>
        <div className="turn">{scene.chapter}</div>
      </header>
      <section className="scene panel">
        <h2>{scene.place}</h2>
        <div className="history">
          <div>
            {history.map((entry, index) => (
              <p key={index}>{entry.speaker
                ? <><strong>{name(entry.speaker)}</strong> {entry.text}</>
                : <em>{entry.text}</em>}</p>
            ))}
          </div>
        </div>
      </section>
      <section className="story-controls" aria-live="polite">
        {line && (
          <button className="dialogue" disabled={choices.length > 0}
            onClick={() => update(advance(story, progress, now()))}>
            {line.speaker
              ? <><strong>{name(line.speaker)}</strong>{line.text}</>
              : <em>{line.text}</em>}
            {!choices.length && <span className="more" aria-hidden="true" />}
          </button>
        )}
        {choices.length > 0 && (
          <div className="actions choices">
            {choices.map(choice => (
              <button key={choice.id} onClick={() => update(choose(story, progress, choice.id, now()))}>
                {choice.text}
              </button>
            ))}
          </div>
        )}
        {end && (
          <div className="panel ending">
            <h2>The end</h2>
            <p>{end}</p>
            <div className="actions">
              <button className="primary" onClick={() => update(startStory(story, now()))}>Start over</button>
              <Link href="/story">Stories</Link>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
