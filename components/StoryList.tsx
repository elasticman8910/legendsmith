"use client";

import Link from "next/link";
import { TEST_TOOLS } from "../src/story/testTools";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Story, SavedStory } from "../src/story/schema";
import { loadStory, clearStory, saveStory } from "../src/story/storage";
import { startStory } from "../src/story/reader";

function StoryCard({ story }: { story: Story }) {
  const router = useRouter();
  const [save, setSave] = useState<SavedStory | null>();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let active = true;
    loadStory(story).then(value => { if (active) setSave(value); });
    return () => { active = false; };
  }, [story]);

  async function open(restart: boolean) {
    if (restart) await clearStory(story.id);
    if (restart || save?.finished) await saveStory(startStory(story, new Date().toISOString()));
    router.push(`/story/${story.id}`);
  }

  return (
    <article className="story-card panel">
      <h2>{story.title}</h2>
      <p>{story.description}</p>
      {confirming ? (
        <>
          <p role="alert">Start over and erase your saved progress and all your notes?</p>
          <div className="actions">
            <button onClick={() => setConfirming(false)}>Cancel</button>
            <button onClick={() => open(true)}>Start over</button>
          </div>
        </>
      ) : (
        <div className="actions">
          <button className="primary" disabled={save === undefined} onClick={() => open(false)}>
            {save && !save.finished ? "Continue" : "Start"}
          </button>
          {save && <button onClick={() => setConfirming(true)}>Start over</button>}
        </div>
      )}
    </article>
  );
}

export default function StoryList({ stories }: { stories: Story[] }) {
  return <nav aria-label="Choose a story">
    {stories.map(story => <StoryCard key={story.id} story={story} />)}
    {TEST_TOOLS && <article className="test-panel">
      <h2>Playtest story <span className="test-tag">TEST</span></h2>
      <p>Play scenes written by the storyteller in chat. Not a real story.</p>
      <Link className="test-control" href="/story/playtest/tools">Open test tools</Link>
    </article>}
  </nav>;
}
