import Link from "next/link";
import { useRef } from "react";
import type { BattleState } from "../src/engine/core/battleState";
import { Icon } from "./BattleIcon";

export function shouldConfirmLeave(storyHref: string | undefined, outcome: BattleState["outcome"] | undefined) {
  return !!storyHref && outcome === null;
}

export default function BattleBack({ storyHref, outcome, pause }: {
  storyHref?: string;
  outcome?: BattleState["outcome"];
  pause: (paused: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  if (!storyHref) return <Link href="/battle"><Icon name="back" />Battles</Link>;
  if (!shouldConfirmLeave(storyHref, outcome)) return <Link href={storyHref} replace><Icon name="back" />Story</Link>;

  return <>
    <Link href={storyHref} onClick={event => {
      event.preventDefault();
      event.stopPropagation();
      pause(true);
      dialog.current?.showModal();
    }}><Icon name="back" />Story</Link>
    <dialog className="leave-fight panel" aria-labelledby="leave-question" ref={dialog}
      onClick={event => event.stopPropagation()} onClose={() => pause(false)}>
      <p id="leave-question">Leave battle? Your progress in this fight will be lost and you will return to the story.</p>
      <div className="actions">
        <Link href={storyHref} replace>Leave</Link>
        <button className="primary" autoFocus onClick={() => dialog.current?.close()}>Stay</button>
      </div>
    </dialog>
  </>;
}
