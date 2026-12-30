"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStory } from "../../../../components/StorySession";
import { questBattle, type QuestRequest } from "../../questActions";
import type { ScreenBattle } from "../../../../components/screenBattle";
import Fight from "./Fight";

function PrepareQuest() {
  const { story, progress } = useStory();
  const id = useSearchParams().get("id");
  const router = useRouter();
  const offer = progress.quests.board.find(o => o.quest === id);
  const day = progress.day;
  const [loaded, setLoaded] = useState<{ day: number; screen: ScreenBattle; request: QuestRequest }>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const level = offer?.level, size = offer?.size;
  const ready = progress.party.length > progress.resting.length;
  useEffect(() => {
    if (!ready || !id || !level || !size) {
      if (!loaded) router.replace("/story/" + story.id + "/camp?tab=quests");
      return;
    }
    if (loaded?.request.id === id) return;
    const request = { id, level, size, storyId: story.id,
      characters: story.characters.map(({ id, name }) => ({ id, name })) };
    let active = true;
    questBattle(request).then(screen => {
      if (active) setLoaded({ day, screen, request });
    }).catch(() => { if (active) fail(true); });
    return () => { active = false; };
  }, [story, id, level, size, day, router, loaded, attempt, ready]);
  // Settlement can remove party members before the result route mounts.
  if (loaded && loaded.day !== day) return null;
  if (error) return <main className="prepare"><p role="alert">Cannot reach that place right now.</p>
    <button onClick={() => { fail(false); retry(attempt+1); }}>Try again</button></main>;
  return loaded?.request.id === id ? <Fight key={id} quest={loaded} /> : <main aria-busy="true" />;
}

export default function QuestPage() {
  return <Suspense><PrepareQuest /></Suspense>;
}
