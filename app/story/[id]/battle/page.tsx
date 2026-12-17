"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import FormationScreen from "../../../../components/FormationScreen";
import { useStory } from "../../../../components/StorySession";
import type { BattleSummary } from "../../../../src/translate/battleSummary";
import { continueStory, startStoryFight } from "../../../../src/story/reader";

export default function StoryBattle() {
  const { story, progress, update, battle, started, setStarted } = useStory();
  const router = useRouter();
  const reader = `/story/${story.id}`;
  useEffect(() => {
    if (!battle || !started) router.replace(reader);
  }, [battle, started, reader, router]);

  if (!battle || !started) return null;
  function proceed(summary: BattleSummary) {
    update(continueStory(story, progress, summary, new Date().toISOString()));
    setStarted(false);
    router.replace(reader);
  }

  return (
    <FormationScreen {...battle}
      initialState={battle.initialState && startStoryFight(battle.initialState, progress)}
      storyHref={reader}
      resultActions={(summary, restart) => (
        <>
          {summary.outcome === "defeat" && <button className="primary" onClick={restart}>Try again</button>}
          <button className={summary.outcome === "victory" ? "primary" : ""} onClick={() => proceed(summary)}>
            Continue story
          </button>
        </>
      )}
    />
  );
}
