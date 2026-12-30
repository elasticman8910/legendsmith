"use client";

import { defaultStoryParty } from "../../../../src/translate/storyField";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import FormationScreen from "../../../../components/FormationScreen";
import { useStory } from "../../../../components/StorySession";
import type { SavedStory } from "../../../../src/story/schema";
import type { BattleSummary } from "../../../../src/translate/battleSummary";
import Copy from "../../../../components/playtest/Copy";
import { battleResult, battleText } from "../../../../src/story/playtestBattle";
import { writePlaytestBattle } from "../../../../src/story/storage";
import { TEST_TOOLS } from "../../../../src/story/testTools";
import Prepare from "../../../../components/Prepare";
import { revealBattle, revealStoryBattle } from "../../../battle/reveal";
import { buildEncounter, type Encounter } from "../../../../src/translate/encounter";
import { scaledBattle } from "../../../../src/translate/fixedBattle";
import { resolveTalk, type BattleTalk, fieldParty, revealedStory } from "../../../../src/story/lineupBattle";
import { continueBattle, pendingBattle } from "../../../../src/story/reader";

export default function StoryBattle() {
  const { story, progress, update, finish, battle, started, setStarted } = useStory();
  const [selection, setSelection] = useState<{ ids:string[]; setups:SavedStory["setups"]; progress:SavedStory["progress"] } | null>(null);
  const [revealed, setRevealed] = useState<{ talk?: BattleTalk; cast?: Encounter["cast"] }>();
  const lineup = selection?.ids ?? null;
  const leaving = useRef(false);
  const router = useRouter();
  const reader = `/story/${story.id}`;
  useEffect(() => {
    if (!leaving.current && (!battle || !started)) router.replace(reader);
  }, [battle, started, reader, router]);

  if (!battle || !started) return null;
  const instruction = pendingBattle(story, progress)!;
  if (story.party && !lineup) {
    return <Prepare story={story} save={progress} screen={battle} battle={instruction} start={(ids, setups, progress) => setSelection({ ids, setups, progress })} />;
  }
  const base = battle.initialState!;
  const size = instruction.lineup?.max ?? 4;
  async function reveal() {
    if (story.id !== "playtest") {
      const data = await revealStoryBattle(story.id, progress.scene_id);
      setRevealed({ talk: data.talk, cast: data.cast });
      return data;
    }
    // Pasted stories exist only in this browser. Never post a cast to a reveal endpoint.
    setRevealed({ talk: resolveTalk(story, instruction) });
    if (!instruction.encounter) return revealBattle(instruction.battle!, size, base.fixedLevel);
    const level = instruction.level!;
    const source = buildEncounter(instruction.encounter, level, size,
      JSON.stringify([story.id, progress.scene_id]), story.characters);
    const full = scaledBattle(source, level, size)!;
    return { units: full.units.filter(u => u.faction === "enemy"),
      objectives: full.objectives, exit_triggers: full.exit_triggers };
  }
  const initial = lineup ? fieldParty(story, instruction, base, progress.party, lineup, selection!.setups, progress.bag, progress.mode, selection!.progress) : defaultStoryParty(base, progress.bag, progress.mode);
  // Use the revealed instruction for both the copied result and the saved fates.
  const complete = revealedStory(story, progress.scene_id, revealed?.cast);
  const played = pendingBattle(complete, progress)!;
  const result = (summary: BattleSummary) =>
    battleResult(progress, played, battle.title, initial, lineup, summary);

  function proceed(summary: BattleSummary) {
    const { save: next, paid } = continueBattle(complete, progress, summary, new Date().toISOString(), lineup ?? undefined);
    if (TEST_TOOLS && next.battles.length > progress.battles.length) writePlaytestBattle(next, result(summary));
    leaving.current = true;
    finish(next, paid);
  }

  return (
    <FormationScreen {...battle}
      initialState={initial}
      size={size} reveal={reveal} storyId={story.id}
      talk={battle.ambushId ? revealed?.talk : resolveTalk(story, instruction)}
      onStart={() => { if (selection) update({ ...progress, setups: selection.setups, progress: selection.progress }); }}
      storyHref={reader}
      resultActions={(summary, restart) => (
        <>
          {summary.outcome === "defeat" && <button className="primary" onClick={restart}>Try again</button>}
          <button className={summary.outcome === "victory" ? "primary" : ""} onClick={() => proceed(summary)}>
            {story.party ? "Continue" : "Continue story"}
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
