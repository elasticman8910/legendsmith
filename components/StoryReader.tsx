"use client";

import "../app/story/chapter.css";
import DialogueBox from "./DialogueBox";
import StoryWaits from "./camp/StoryWaits";
import { pendingRoad } from "../src/story/road";
import { travelHint } from "../src/story/trips";
import ScenePicture from "./ScenePicture";
import { scenePicture } from "../src/story/places";
import { EnemyNames } from "./RoleTag";
import { useContext, useEffect, useRef } from "react";
import { OpenEnds } from "./playtest/PlaytestSession";
import SkipBattle from "./playtest/SkipBattle";
import { TEST_TOOLS } from "../src/story/testTools";
import OwnAction from "./playtest/OwnAction";
import OpenEnd from "./playtest/OpenEnd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { goals } from "./battleGoals";
import { useStory } from "./StorySession";
import NoteIcon from "./notes/NoteIcon";
import LinePin from "./LinePin";
import { Icon } from "./BattleIcon";
import {
  advance, chapterCard, nextChapter, choose, currentLine, readScene, openStory, earlierLines, ending, endingRecap, startStory, visibleChoices,
} from "../src/story/reader";

function Tent() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"
    stroke="currentColor" strokeWidth="2" fill="none">
    <path d="M10 2l11 19H3L14 2M8 21l4-8 4 8" />
  </svg>;
}

function now() {
  return new Date().toISOString();
}

export default function StoryReader() {
  const { story, progress, update, battle, setStarted } = useStory();
  const router = useRouter();

  function beginBattle() {
    setStarted(true);
    router.push(`/story/${story.id}/battle`);
  }

  function name(id: string) {
    return id === "char_player" ? "You" : story.characters.find(c => c.id === id)?.name;
  }

  const ends = useContext(OpenEnds);
  const scene = readScene(story, progress);
  const picture = scenePicture(story, scene);
  const trip = travelHint(story, progress);
  const opening = useRef<typeof progress | null>(null);
  useEffect(() => {
    if (opening.current === progress || ((!progress.after || trip) && !pendingRoad(progress))) return;
    opening.current = progress;
    update(openStory(story, progress));
  }, [story, progress, update, trip]);
  const history = earlierLines(story, progress);
  const waiting = !progress.after && ends?.includes(scene.id);
  const line = waiting ? null : currentLine(story, progress);
  const choices = visibleChoices(story, progress);
  const end = waiting ? null : ending(story, progress);
  const camp = !end && (story.places || progress.party.length > 0) ? `/story/${story.id}/camp` : null;
  const chapter = chapterCard(story, progress);
  const recap = endingRecap(story, progress);
  const canWrite = TEST_TOOLS && story.id === "playtest" && (choices.length === 2 || choices.length === 3);
  const buttons = choices.map(choice => (
    <button key={choice.id} onClick={() => update(choose(story, progress, choice.id, now()))}>
      {choice.text}
    </button>
  ));

  return (
    <main className="reader">
      {picture && <ScenePicture key={picture} id={picture} />}
      <header className="story-header">
        {ends ? <Link className="test-control" href="/story/playtest/tools">Test tools</Link>
          : <Link className="stories-back" href="/story" aria-label="Stories"><Icon name="back" /><span>Stories</span></Link>}
        {camp && <Link className="notes-link camp-link" href={camp + (story.places ? "?tab=map" : "")}><Tent />Camp</Link>}
        <Link className="notes-link" href={`/story/${story.id}/notes`}><NoteIcon name="notes" />Notes</Link>
        <h1>{story.title}</h1>
        <div className="turn">{scene.chapter}</div>
      </header>
      <section className="scene panel">
        <h2>{scene.place}</h2>
        <div className="history">
          <div>
            {history.map((entry, index) => (
              <p key={index}>{entry.speaker
                ? <><strong>{name(entry.speaker)}</strong> {entry.text}</>
                : <em>{entry.text}</em>}</p>
            ))}
          </div>
        </div>
      </section>
      <section className="story-controls" aria-live="polite">
        {trip ? <StoryWaits trip={trip} /> : <>
        {waiting && ends && <OpenEnd ends={ends} />}
        {line && (
          <DialogueBox storyId={story.id} line={{ ...line, speakerName: line.speaker ? name(line.speaker) : undefined }}
            more={!choices.length} onNext={choices.length ? undefined : () => update(advance(story, progress, now()))} />
        )}
        {line && <LinePin />}
        {canWrite ? <OwnAction key={scene.id}>{buttons}</OwnAction> :
          choices.length > 0 && <div className="actions choices">{buttons}</div>}
        {battle?.initialState && (
          <section className="fight" aria-label="Battle ahead">
            <div className="kicker">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 4l11 11M4 4v4M4 4h4M13 17l4-4M16 19l3-3M18 21l3-3M20 4L9 15M20 4v4M20 4h-4M11 17l-4-4M8 19l-3-3" />
              </svg>
              Battle ahead
            </div>
            <h2>{battle.title}</h2>
            {battle.description && <div>{battle.description}</div>}
            {battle.ambushId ? <div>You cannot see the enemy.</div> : <EnemyNames state={battle.initialState} />}
            <ul>
              <li><Icon name="flag" />Win: {battle.goalText?.win ?? goals(battle.initialState, "win")}</li>
              <li><Icon name="loss" />Lose: {(battle.goalText?.lose ?? goals(battle.initialState, "lose")) || "all allies are out"}</li>
            </ul>
            <div className="actions">
              {camp && <Link className="camp-first" href={camp}><Tent />Camp first</Link>}
              <button className="primary" onClick={beginBattle}>Begin battle</button>
            </div>
            {camp && progress.story_mode && <Link className="send-link" href={`/story/${story.id}/send`}>Send them</Link>}
            {TEST_TOOLS && <SkipBattle key={scene.id} />}
          </section>
        )}
        {chapter && (
          <section className="fight chapter-complete" aria-label="Chapter complete">
            <div className="kicker"><NoteIcon name="notes" />Chapter {chapter.chapter} complete</div>
            <h2>{chapter.title}</h2>
            <small>Saved to your notes:</small>
            <p>{chapter.text}</p>
            <div className="actions">
              <Link href={`/story/${story.id}/notes?recap=${chapter.chapter}&from=chapter`}>
                <NoteIcon name="pen" />Edit recap
              </Link>
              <button className="primary" onClick={() => update(nextChapter(story, progress, now()))}>Next chapter</button>
            </div>
          </section>
        )}
        {end && (
          <div className="panel ending">
            <h2>The end</h2>
            <p>{end}</p>
            {recap && <div className="saved-recap">
              <strong>Saved to your notes</strong>
              <span>{recap.text}</span>
            </div>}
            <div className="actions">
              <button className="primary" onClick={() => update(startStory(story, now()))}>Start over</button>
              <Link href="/story">Stories</Link>
            </div>
          </div>
        )}
        </>}
      </section>
    </main>
  );
}
