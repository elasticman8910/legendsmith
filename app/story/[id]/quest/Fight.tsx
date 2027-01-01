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
import { continueBattle, offerRetry, pendingBattle } from "../../../../src/story/reader";

import { revealQuest, type QuestRequest } from "../../questActions";
import type { ScreenBattle } from "../../../../components/screenBattle";
import type { BattleInstruction } from "../../../../src/story/schema";
import { roadFight } from "../../../../src/story/road";
import { goals } from "../../../../components/battleGoals";

import type { XP } from "../../../../src/story/progress";
type Quest = { xp: XP; screen: ScreenBattle; request: QuestRequest };

export default function Fight({ quest }: { quest?: Quest }) {
  const { story, progress, plan, update, finish, finishQuest, battle: pending, started, setStarted } = useStory();
  const battle = quest?.screen ?? pending;
  const picked = plan?.quest === quest?.request.id ? plan?.chosen : undefined;
  const xp = quest?.xp ?? plan?.xp;
  const [selection, setSelection] = useState<{ ids:string[]; setups:SavedStory["setups"]; progress:SavedStory["progress"] } | null>(null);
  const [revealed, setRevealed] = useState<{ talk?: BattleTalk; cast?: Encounter["cast"] }>();
  const lineup = selection?.ids ?? null;
  const leaving = useRef(false);
  const router = useRouter();
  const reader = `/story/${story.id}`;
  useEffect(() => {
    if (!quest && !leaving.current && (!battle || !started)) router.replace(reader);
  }, [quest, battle, started, reader, router]);

  if (!battle || (!quest && !started)) return null;
  const board = reader + "/camp?tab=quests";
  const road = quest && roadFight(progress, quest.request.id);
  const back = road ? reader + "/camp?place" : board + "&quest=" + quest?.request.id;
  const base = battle.initialState!;
  const instruction: BattleInstruction & { optionalHero?: boolean } = quest ? {
    type: "battle", optionalHero: true, level: quest.request.level, lineup: { max: quest.request.size },
    guests: base.units.filter(u => u.guest).map(u => u.id), victory: board, defeat: board,
  } : pendingBattle(story, progress)!;
  function screen(state: typeof base) {
    return quest ? { ...battle!, goalText: { win: battle!.goalText?.win ?? goals(state,"win"),
      lose: goals(state,"lose",false,true) } } : battle!;
  }
  if ((quest || story.party) && !lineup) {
    return <Prepare picked={picked} questBack={quest && back} story={story} save={progress} screen={screen(base)} battle={instruction} start={(ids, setups, progress) => setSelection({ ids, setups, progress })} />;
  }
  const size = instruction.lineup?.max ?? 4;
  async function reveal() {
    if (quest) return revealQuest(quest.request);
    if (story.id !== "playtest") {
      const data = await revealStoryBattle(story.id, progress.scene_id, base.enemyShift);
      setRevealed({ talk: data.talk, cast: data.cast });
      return data;
    }
    // Pasted stories exist only in this browser. Never post a cast to a reveal endpoint.
    setRevealed({ talk: resolveTalk(story, instruction) });
    if (!instruction.encounter) return revealBattle(instruction.battle!, size, base.fixedLevel, base.enemyShift);
    const level = instruction.level!;
    const source = buildEncounter(instruction.encounter, level, size,
      JSON.stringify([story.id, progress.scene_id]), story.characters);
    const full = scaledBattle(source, level, size, base.enemyShift)!;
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
    if (quest) {
      if (leaving.current) return;
      leaving.current = true;
      return finishQuest(quest.request.id, lineup!, { ...summary, xp });
    }
    const { save: next, paid } = continueBattle(complete, progress, { ...summary, xp }, new Date().toISOString(), lineup ?? undefined);
    if (TEST_TOOLS && next.battles.length > progress.battles.length) writePlaytestBattle(next, result(summary));
    leaving.current = true;
    finish(next, paid);
  }

  return (
    <FormationScreen {...screen(initial)} questReturn={quest && proceed}
      initialState={initial}
      size={size} reveal={reveal} storyId={story.id}
      talk={battle.ambushId ? revealed?.talk : resolveTalk(story, instruction)}
      onStart={() => { if (selection) update({ ...progress, setups: selection.setups, progress: selection.progress }); }}
      storyHref={quest ? (road || progress.story_mode ? back : board) : plan ? reader + "/send" : reader}
      resultActions={(summary, restart) => (
        <>
          {offerRetry(progress.party, lineup ?? [], summary) &&
            <button className={summary.outcome === "defeat" ? "primary" : ""} onClick={restart}>Try again</button>}
          <button className={summary.outcome === "victory" ? "primary" : ""} onClick={() => proceed(summary)}>
            {quest ? (summary.outcome === "victory" ? "Continue" : "Return to Camp") : story.party ? "Continue" : "Continue story"}
          </button>
          {!quest && summary.outcome === "defeat" && progress.mode === "easy" &&
            <button onClick={() => { setStarted(false); router.replace(reader); }}>Back to before the battle</button>}
          {!quest && TEST_TOOLS && <div className="battle-copy">
            <Copy label="Copy battle result" text={battleText(result(summary))} />
            <span className="test-tag">TEST</span>
          </div>}
        </>
      )}
    />
  );
}
