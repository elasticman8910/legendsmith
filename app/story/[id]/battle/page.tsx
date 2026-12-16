"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Icon } from "../../../../components/BattleIcon";
import BattlePlay from "../../../../components/BattlePlay";
import { useStory } from "../../../../components/StorySession";
import { continueStory } from "../../../../src/story/reader";

export default function StoryBattle() {
  const { story, progress, update, battle, started, setStarted } = useStory();
  const router = useRouter();
  const reader = `/story/${story.id}`;
  useEffect(() => {
    if (!battle || !started) router.replace(reader);
  }, [battle, started, reader, router]);

  if (!battle || !started) return null;
  function proceed(outcome: "victory" | "defeat") {
    update(continueStory(story, progress, outcome, new Date().toISOString()));
    setStarted(false);
    router.replace(reader);
  }

  return (
    <BattlePlay {...battle}
      back={<Link href={reader} replace><Icon name="back" />Story</Link>}
      resultActions={(outcome, restart) => (
        <>
          {outcome === "defeat" && <button className="primary" onClick={restart}>Try again</button>}
          <button className={outcome === "victory" ? "primary" : ""} onClick={() => proceed(outcome)}>
            Continue story
          </button>
        </>
      )}
    />
  );
}
