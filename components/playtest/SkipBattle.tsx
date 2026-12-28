import { useEffect, useRef, useState } from "react";
import { canSkip, limitTurns, skipBattle, skippedResult, skipLineup } from "../../src/story/playtestBattle";
import { pendingBattle } from "../../src/story/reader";
import { writePlaytestBattle } from "../../src/story/storage";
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
  const { story, progress, battle, update } = useStory();
  const instruction = pendingBattle(story, progress)!;
  const [won, setWon] = useState(true);
  const [fallen, setFallen] = useState<string[]>([]);
  const [turns, setTurns] = useState(5);
  const allowed = canSkip(progress, instruction, fallen);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function proceed() {
    if (!allowed || !battle?.initialState) return;
    const next = skipBattle(story, progress, won ? "victory" : "defeat", turns, fallen, new Date().toISOString());
    if (next.battles.length === progress.battles.length) return;
    writePlaytestBattle(next, skippedResult(next, instruction, battle.title, battle.initialState));
    close();
    update(next);
  }

  return (
    <dialog ref={dialog} className="test-panel skip-sheet" aria-labelledby="skip-title" onCancel={close}>
      <h2 id="skip-title">Skip this battle <span className="test-tag">TEST</span></h2>
      <strong>Outcome</strong>
      <div className="test-row">
        <button className="test-control" aria-pressed={won} onClick={() => setWon(true)}>Won</button>
        <button className="test-control" aria-pressed={!won} onClick={() => setWon(false)}>Lost</button>
      </div>
      <strong>Who fell</strong>
      <div className="skip-members">
        {skipLineup(story, progress, instruction).map(({ character, name }) => (
          <label className="test-control" key={character}>
            <input type="checkbox" checked={fallen.includes(character)}
              onChange={e => setFallen(e.target.checked ? [...fallen, character] : fallen.filter(id => id !== character))} />
            {name}
          </label>
        ))}
      </div>
      <div className="skip-turns">
        <strong>Turns</strong>
        <button className="test-control" aria-label="Fewer turns" disabled={turns === 1}
          onClick={() => setTurns(limitTurns(turns - 1))}>−</button>
        <output>{turns}</output>
        <button className="test-control" aria-label="More turns" disabled={turns === 99}
          onClick={() => setTurns(limitTurns(turns + 1))}>+</button>
      </div>
      {!allowed && <div role="alert">The protagonist cannot die in this battle.</div>}
      <div className="test-row">
        <button className="test-control" onClick={close}>Cancel</button>
        <button className="test-control" disabled={!allowed} onClick={proceed}>Continue story</button>
      </div>
    </dialog>
  );
}
