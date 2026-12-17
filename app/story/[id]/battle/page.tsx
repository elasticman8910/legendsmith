"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import FormationScreen from "../../../../components/FormationScreen";
import { useStory } from "../../../../components/StorySession";
import type { BattleSummary } from "../../../../src/translate/battleSummary";
import Prepare from "../../../../components/Prepare";
import { fieldParty } from "../../../../src/story/lineupBattle";
import { continueStory, pendingBattle, startStoryFight } from "../../../../src/story/reader";

export default function StoryBattle() {
  const { story, progress, update, battle, started, setStarted } = useStory();
  const [lineup, setLineup] = useState<string[] | null>(null);
  const router = useRouter();
  const reader = `/story/${story.id}`;
  useEffect(() => {
    if (!battle || !started) router.replace(reader);
  }, [battle, started, reader, router]);

  if (!battle || !started) return null;
  const instruction = pendingBattle(story, progress)!;
  if (story.party && !lineup) {
    return <Prepare story={story} save={progress} screen={battle} battle={instruction} start={setLineup} />;
  }
  const base = battle.initialState!;
  const initial = lineup ? fieldParty(story, instruction, base, progress.party, lineup) : base;
  function proceed(summary: BattleSummary) {
    update(continueStory(story, progress, summary, new Date().toISOString(), lineup ?? undefined));
    setStarted(false);
    router.replace(reader);
  }

  return (
    <FormationScreen {...battle}
      initialState={startStoryFight(initial, progress)}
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
