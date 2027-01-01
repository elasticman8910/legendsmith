"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStory } from "../../../../components/StorySession";
import { questBattle, type QuestRequest } from "../../questActions";
import type { ScreenBattle } from "../../../../components/screenBattle";
import { enemyShift } from "../../../../src/translate/fixedBattle";
import { roadFight } from "../../../../src/story/road";
import Fight from "./Fight";

function PrepareQuest() {
  const { story, progress, plan } = useStory();
  const params = useSearchParams();
  const id = params.get("id");
  const raw = progress.story_mode ? params.get("shift") ?? "0" : "0";
  const shift = enemyShift.safeParse(Number(raw)).data;
  const xp = progress.story_mode ? params.get("xp") ?? "normal" : "normal";
  const valid = shift !== undefined && String(shift) === raw && ["none","normal","double"].includes(xp);
  const router = useRouter();
  const offer = progress.quests.board.find(o => o.quest === id) ?? (id ? roadFight(progress,id)?.offer : undefined);
  const away = offer?.at && offer.at !== progress.place;
  const day = progress.day;
  const [loaded, setLoaded] = useState<{ day: number; screen: ScreenBattle; request: QuestRequest }>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const level = offer?.level, size = offer?.size;
  const ready = progress.party.length > progress.resting.length;
  useEffect(() => {
    if (away) {
      router.replace("/story/" + story.id + "/camp?tab=quests&quest=" + encodeURIComponent(id!));
      return;
    }
    if (!ready || !id || !level || !size || !valid || level + shift < 1 || level + shift > 40) {
      if (!loaded) router.replace("/story/" + story.id + "/camp?tab=quests");
      return;
    }
    if (loaded?.request.id === id && loaded.request.shift === shift) return;
    const request = { id, level, size, shift, storyId: story.id,
      characters: story.characters.map(({ id, name }) => ({ id, name })) };
    if (plan?.quest === id && plan.shift === shift && plan.screen) {
      setLoaded({ day, screen: plan.screen, request });
      return;
    }
    let active = true;
    questBattle(request).then(screen => {
      if (active) setLoaded({ day, screen, request });
    }).catch(() => { if (active) fail(true); });
    return () => { active = false; };
  }, [away, story, id, level, size, day, router, loaded, attempt, ready, shift, valid, plan]);
  // Settlement can remove party members before the result route mounts.
  if (away) return null;
  if (loaded && loaded.day !== day) return null;
  if (error) return <main className="prepare"><p role="alert">Cannot reach that place right now.</p>
    <button onClick={() => { fail(false); retry(attempt+1); }}>Try again</button></main>;
  if (!valid || (xp !== "none" && xp !== "normal" && xp !== "double")) return null;
  return loaded?.request.id === id && loaded.request.shift === shift
    ? <Fight key={id + shift} quest={{ ...loaded, xp }} /> : <main aria-busy="true" />;
}

export default function QuestPage() {
  return <Suspense><PrepareQuest /></Suspense>;
}
