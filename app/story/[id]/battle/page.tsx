"use client";

import { defaultStoryParty } from "../../../../src/translate/storyField";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import FormationScreen from "../../../../components/FormationScreen";
import { useStory } from "../../../../components/StorySession";
import type { SavedStory } from "../../../../src/story/schema";
import type { BattleSummary } from "../../../../src/translate/battleSummary";
import Copy from "../../../../components/playtest/Copy";
import { battleResult, battleText } from "../../../../src/story/playtestBattle";
import { writePlaytestBattle } from "../../../../src/story/storage";
import { TEST_TOOLS } from "../../../../src/story/testTools";
import Prepare from "../../../../components/Prepare";
import { fieldParty } from "../../../../src/story/lineupBattle";
import { continueStory, pendingBattle } from "../../../../src/story/reader";

export default function StoryBattle() {
  const { story, progress, update, battle, started, setStarted } = useStory();
  const [selection, setSelection] = useState<{ ids:string[]; setups:SavedStory["setups"] } | null>(null);
  const lineup = selection?.ids ?? null;
  const router = useRouter();
  const reader = `/story/${story.id}`;
  useEffect(() => {
    if (!battle || !started) router.replace(reader);
  }, [battle, started, reader, router]);

  if (!battle || !started) return null;
  const instruction = pendingBattle(story, progress)!;
  if (story.party && !lineup) {
    return <Prepare story={story} save={progress} screen={battle} battle={instruction} start={(ids, setups) => setSelection({ ids, setups })} />;
  }
  const base = battle.initialState!;
  const initial = lineup ? fieldParty(story, instruction, base, progress.party, lineup, selection!.setups, progress.bag, progress.mode) : defaultStoryParty(base, progress.bag, progress.mode);
  const result = (summary: BattleSummary) =>
    battleResult(progress, instruction, battle.title, initial, lineup, summary);

  function proceed(summary: BattleSummary) {
    const next = continueStory(story, progress, summary, new Date().toISOString(), lineup ?? undefined);
    if (TEST_TOOLS && next.battles.length > progress.battles.length) writePlaytestBattle(next, result(summary));
    update(next);
    setStarted(false);
    router.replace(reader);
  }

  return (
    <FormationScreen {...battle}
      initialState={initial}
      size={instruction.lineup?.max ?? 4}
      onStart={() => { if (selection) update({ ...progress, setups: selection.setups }); }}
      storyHref={reader}
      resultActions={(summary, restart) => (
        <>
          {summary.outcome === "defeat" && <button className="primary" onClick={restart}>Try again</button>}
          <button className={summary.outcome === "victory" ? "primary" : ""} onClick={() => proceed(summary)}>
            Continue story
          </button>
          {summary.outcome === "defeat" && progress.mode === "easy" &&
            <button onClick={() => { setStarted(false); router.replace(reader); }}>Back to before the battle</button>}
          {TEST_TOOLS && <div className="battle-copy">
            <Copy label="Copy battle result" text={battleText(result(summary))} />
            <span className="test-tag">TEST</span>
          </div>}
        </>
      )}
    />
  );
}
