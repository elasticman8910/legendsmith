"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { revealBattle } from "../app/battle/reveal";
import { formationTap, openFormation, retryBattle, startBattle, type Formation } from "../src/engine/core/formation";
import type { BattleState } from "../src/engine/core/battleState";
import type { ScreenBattle } from "./screenBattle";
import BattlePlay from "./BattlePlay";
import BattleBack, { useBoardView } from "./BattleBack";
import { Icon } from "./BattleIcon";
import { goals } from "./battleGoals";
import { UnitDetails } from "./UnitDetails";
import type { BattleSummary } from "../src/translate/battleSummary";

const BattleGrid = dynamic(() => import("./BattleGrid"), { ssr: false });

type Props = ScreenBattle & {
  storyHref?: string;
  onStart?: () => void;
  size?: number;
  resultActions?: (summary: BattleSummary, restart: () => void) => React.ReactNode;
};

export function Instructions({ formation }: { formation: Formation }) {
  const { board, inspected, ambush } = formation;
  const unit = board.units.find(u => u.id === (inspected ?? board.selectedUnitId));
  if (unit) return <UnitDetails unit={unit} inspecting={inspected !== null} />;
  return <div>
    <strong>{ambush && "Ambush! "}Place your units</strong>
    <div className="stats">{ambush ? "You cannot see the enemy yet. Tap a unit, then a gold tile."
      : "Tap a unit, then a gold tile. Tap another unit to swap places."}</div>
    {!ambush && <div className="first-mover">
      {board.firstMover === "enemy" ? <strong>The enemy moves first.</strong> : "You move first."}
    </div>}
  </div>;
}

export default function FormationScreen(props: Props) {
  const { diamonds } = useBoardView();
  const { title, initialState, deployment, storyHref } = props;
  const [formation, setFormation] = useState(() => initialState && openFormation(initialState, deployment));
  const [playing, setPlaying] = useState<BattleState | null>(null);
  const [seed, setSeed] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function retry() {
    if (!playing) return;
    const next = retryBattle(playing, deployment);
    setPlaying(next.playing);
    setFormation(next.formation);
    setAttempt(n => n + 1);
    window.scrollTo(0, 0);
  }

  async function start() {
    if (!initialState || !formation || pending) return;
    setPending(true);
    try {
      let initial = initialState;
      if (props.ambushId) {
        const revealed = await revealBattle(props.ambushId, props.size, initialState.fixedLevel);
        const enemies = revealed.units.filter(u => u.faction === "enemy");
        // Redaction removed the file goals. Fielding may have added a story death goal since then.
        const goals = revealed.objectives;
        const objectives = { ...goals, lose: [...goals.lose, ...initialState.objectives.lose] };
        initial = { ...initialState, ...revealed, objectives, units: [...initialState.units, ...enemies] };
      }
      if (initial.rules.enemy_ai === "scored") {
        const enemySeed = seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
        initial = { ...initial, enemySeed };
      }
      const first = startBattle(initial, formation, deployment);
      if (!first) return setError(initial.units.some(u => u.borrowed) ? "Leave a free square beside each Beastmaster." : "Place every ally on a different gold tile.");
      props.onStart?.();
      setSeed(first.enemySeed);
      setPlaying(first);
      setFormation(null);
    } catch {
      setError("Could not load the ambush. Tap Start battle to retry.");
    } finally {
      setPending(false);
    }
  }

  if (!formation || !initialState) {
    return <BattlePlay key={attempt} {...props} initialState={playing} retry={retry} />;
  }
  const { board, inspected, zone } = formation;
  const text = props.goalText ?? { win: goals(board, "win"), lose: goals(board, "lose") };
  return <main className={diamonds ? "battle formation diamonds" : "battle formation"}>
    <header>
      <BattleBack storyHref={storyHref} />
      <h1>{title}</h1>
      <div className="turn">Place your units</div>
    </header>
    <div className="battle-stage">
      <div className="grid-frame">
        <BattleGrid diamonds={diamonds} state={board} focus={{ kind: "formation", id: inspected, zone }}
          onTile={(column, row) => {
            if (!pending) setFormation(formationTap(formation, { column, row }));
          }} />
      </div>
      <section className="turn-panel">
        <div className="unit-info" aria-live="polite"><Instructions formation={formation} /></div>
        <div className="actions">
          <button disabled={pending} onClick={() => {
            setError("");
            setFormation(openFormation(initialState, deployment));
          }}><Icon name="restart" />Reset</button>
          <button disabled={pending} className="primary" onClick={start}><Icon name="flag" />Start battle</button>
        </div>
        <section className="panel goals" aria-label="Goals">
          <h3>Goals</h3>
          <div><Icon name="flag" />Win: {text.win}</div>
          <div><Icon name="loss" />Lose: {text.lose || "all allies are out"}</div>
        </section>
        {error && <div role="alert">{error}</div>}
      </section>
    </div>
  </main>;
}
