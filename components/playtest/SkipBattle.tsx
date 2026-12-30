import { useEffect, useRef, useState } from "react";
import { canSkip, otherFighters, limitTurns, skipWithRewards, skippedResult, skipLineup } from "../../src/story/playtestBattle";
import { pendingBattle } from "../../src/story/reader";
import { writePlaytestBattle } from "../../src/story/storage";
import { revealStoryBattle } from "../../app/battle/reveal";
import { revealedStory } from "../../src/story/lineupBattle";
import type { Encounter } from "../../src/translate/encounter";
import { useStory } from "../StorySession";

export default function SkipBattle() {
  const [open, setOpen] = useState(false);
  return <>
    <button className="test-control skip-trigger" onClick={() => setOpen(true)}>
      Skip battle <span className="test-tag">TEST</span>
    </button>
    {open && <SkipSheet close={() => setOpen(false)} />}
  </>;
}

function SkipSheet({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { story, progress, battle, finish } = useStory();
  const [cast, setCast] = useState<Encounter["cast"]>();
  const [error, setError] = useState(false);
  const complete = revealedStory(story, progress.scene_id, cast);
  const instruction = pendingBattle(complete, progress)!;
  const [won, setWon] = useState(true);
  const [fates, setFates] = useState<Record<string, string>>({});
  const standard = progress.mode !== "easy";
  const down = Object.keys(fates).filter(id => fates[id] === "Down");
  const dead = Object.keys(fates).filter(id => fates[id] === "Died");
  const [turns, setTurns] = useState(5);
  const [revealed, reveal] = useState(!battle?.ambushId);
  async function showOthers() {
    if (instruction.encounter && !instruction.encounter.cast) {
      try {
        const data = await revealStoryBattle(story.id, progress.scene_id);
        setCast(data.cast);
      } catch {
        setError(true);
        return;
      }
    }
    reveal(true);
  }
  const others = otherFighters(instruction);
  const failedGoal = won && battle?.initialState?.objectives.lose.some(goal =>
    goal.type === "defeat_target" && [...down, ...dead].includes(goal.target_id));
  const allowed = !failedGoal && (revealed || !instruction.encounter) && canSkip(progress, won ? "victory" : "defeat", dead, instruction, down);
  function row(character: string, name: string, canDie: boolean) {
    return <div className="skip-member" key={character} role="group" aria-label={name}>
      <span>{name}</span>
      {["Standing", "Down", "Died"].map(fate => fate === "Died" && !canDie ? null :
        <button key={fate} className="test-control" aria-pressed={(fates[character] ?? "Standing") === fate}
          onClick={() => setFates({ ...fates, [character]: fate })}>{fate}</button>)}
    </div>;
  }

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function proceed() {
    if (!allowed || !battle?.initialState) return;
    const { save: next, paid } = skipWithRewards(complete, progress, won ? "victory" : "defeat", turns, down, new Date().toISOString(), dead);
    if (next.battles.length === progress.battles.length) return;
    writePlaytestBattle(next, skippedResult(next, instruction, battle.title));
    close();
    finish(next, paid);
  }

  return (
    <dialog ref={dialog} className="test-panel skip-sheet" aria-labelledby="skip-title" onCancel={close}>
      <h2 id="skip-title">Skip this battle <span className="test-tag">TEST</span></h2>
      <strong>Outcome</strong>
      <div className="test-row">
        <button className="test-control" aria-pressed={won} onClick={() => setWon(true)}>Won</button>
        <button className="test-control" disabled={standard} aria-pressed={!won} onClick={() => setWon(false)}>Lost</button>
      </div>
      {standard && <small>A loss in Standard is game over.</small>}
      <strong>At the end of the fight</strong>
      <div className="skip-members">
        {skipLineup(story, progress, instruction).map(m => row(m.character, m.name, standard && m.id !== "hero"))}
        {!revealed && instruction.encounter && <button className="test-control" onClick={showOthers}>Reveal for skip</button>}
        {error && !revealed && <small>Could not reveal the ambush. Try again.</small>}
        {revealed && others.length > 0 && <>
          <strong>Others in this fight</strong>
          {others.map(m => row(m.character, story.characters.find(c => c.id === m.character)?.name ?? m.character,
            standard || m.enemy))}
        </>}
      </div>
      {!allowed && revealed && <small>The chosen fates contradict the outcome.</small>}
      <div className="skip-turns">
        <strong>Turns</strong>
        <button className="test-control" aria-label="Fewer turns" disabled={turns === 1}
          onClick={() => setTurns(limitTurns(turns - 1))}>−</button>
        <output>{turns}</output>
        <button className="test-control" aria-label="More turns" disabled={turns === 99}
          onClick={() => setTurns(limitTurns(turns + 1))}>+</button>
      </div>
      <div className="test-row">
        <button className="test-control" onClick={close}>Cancel</button>
        <button className="test-control" disabled={!allowed} onClick={proceed}>Continue story</button>
      </div>
    </dialog>
  );
}
