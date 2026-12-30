"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useStory } from "../../../../components/StorySession";
import { pendingBattle } from "../../../../src/story/reader";
import index from "../../../../data/battles/index.json";
import { goals } from "../../../../components/battleGoals";
import SendParty from "../../../../components/camp/SendParty";
import "../../../../components/camp/camp.css";

export default function Send() {
  const { story, progress, battle } = useStory();
  const router = useRouter();
  const fight = pendingBattle(story, progress);
  const leaving = useRef(false);
  const ready = progress.story_mode && !!fight && !!battle && !!progress.party.length;
  useEffect(() => {
    if (!leaving.current && (!ready || history.state?.unconfirmed)) router.replace("/story/" + story.id);
  }, [ready, router, story.id]);
  if (!ready) return null;
  const description = battle.description ?? index.find(b => b.id === fight.battle)?.description;
  const objective = battle.goalText?.win ?? goals(battle.initialState!, "win");
  return <SendParty instruction={fight} title={battle.title} leaving={() => { leaving.current = true; }}>
    <section><h2>{battle.title}</h2><p>{description}</p></section>
    <section><h2>Objective</h2><p>{objective.charAt(0).toUpperCase() + objective.slice(1)}</p>
      {battle.ambushId && <p>You cannot see the enemy.</p>}</section>
  </SendParty>;
}
