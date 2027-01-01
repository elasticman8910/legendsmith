"use client";
import type { BattleTalk } from "../src/story/lineupBattle";

import dynamic from "next/dynamic";
import { useState } from "react";
import { revealBattle } from "../app/battle/reveal";
import { formationTap, openFormation, retryBattle, startBattle, type Formation } from "../src/engine/core/formation";
import type { BattleState } from "../src/engine/core/battleState";
import type { ScreenBattle } from "./screenBattle";
import BattlePlay from "./BattlePlay";
import { Cursor, DirectionPad, useCursor } from "./DirectionPad";
import { BattleMenu, useBattleSettings, useBoardView } from "./BattleBack";
import { Icon } from "./BattleIcon";
import { goals } from "./battleGoals";
import { UnitDetails } from "./UnitDetails";
import type { BattleSummary } from "../src/translate/battleSummary";

const BattleGrid = dynamic(() => import("./BattleGrid"), { ssr: false });

type Props = ScreenBattle & {
  storyHref?: string;
  storyId?: string;
  talk?: BattleTalk;
  reveal?: () => ReturnType<typeof revealBattle>;
  onStart?: () => void;
  size?: number;
  questReturn?: (summary: BattleSummary) => void;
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
  const { initialState, deployment } = props;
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
        const revealed = await (props.reveal?.() ?? revealBattle(props.ambushId, props.size, initialState.fixedLevel));
        const enemies = revealed.units.filter(u => u.faction === "enemy");
        // Redaction removed the file goals. Fielding may have added a story death goal since then.
        const goals = revealed.objectives;
        const objectives = { ...goals, lose: [...goals.lose, ...initialState.objectives.lose.filter(g => g.type === "unit_dies")] };
        initial = { ...initialState, exit_triggers: revealed.exit_triggers, objectives, units: [...initialState.units, ...enemies] };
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
      setError(props.questReturn ? "Cannot reach that place right now." : "Could not load the ambush. Tap Start battle to retry.");
    } finally {
      setPending(false);
    }
  }

  if (!formation || !initialState) {
    return <BattlePlay key={attempt} {...props} initialState={playing} retry={retry} />;
  }
  return <Placement {...props} formation={formation} setFormation={setFormation}
    pending={pending} start={start} error={error} reset={() => {
      setError("");
      setFormation(openFormation(initialState, deployment));
    }} />;
}

function Placement({ title, description, storyHref, goalText, formation, setFormation, pending, start, reset, error }:
  Pick<Props, "title" | "description" | "storyHref" | "goalText"> & {
    formation: Formation;
    setFormation: (next: Formation) => void;
    pending: boolean;
    start: () => void;
    reset: () => void;
    error: string;
  }) {
  const { board, inspected, zone } = formation;
  const view = useBoardView();
  const settings = useBattleSettings();
  const [paused, pause] = useState(false);
  const { cursor, point } = useCursor(board, settings.pad.enabled);
  function place(column: number, row: number) {
    if (pending || paused) return;
    if (cursor) point({ column, row });
    setFormation(formationTap(formation, { column, row }));
  }
  const text = goalText ?? { win: goals(board, "win"), lose: goals(board, "lose") };
  return <main className={view.diamonds ? "battle formation diamonds" : "battle formation"}>
    <header>
      <BattleMenu placement storyHref={storyHref} view={view} settings={settings} pause={pause} />
      <h1>{title}</h1>
      <div className="turn">Place your units</div>
    </header>
    <div className="battle-stage">
      <div className="grid-frame">
        <BattleGrid sprites={settings.sprites.enabled} diamonds={view.diamonds} cursor={cursor} onTurn={view.rotate} motion={settings.motion}
          state={board} focus={{ kind: "formation", id: inspected, zone }} onTile={place} />
        {cursor && !view.diamonds && <Cursor tile={cursor} />}
      </div>
      {cursor && <DirectionPad turn={view.turn} diamonds={view.diamonds} cursor={cursor}
        point={point} paused={paused} select={() => place(cursor.column, cursor.row)} />}
      <section className="turn-panel">
        <div className="unit-info" aria-live="polite"><Instructions formation={formation} /></div>
        <div className="actions">
          <button disabled={pending} onClick={reset}><Icon name="restart" />Reset</button>
          <button disabled={pending} className="primary" onClick={start}><Icon name="flag" />{error === "Cannot reach that place right now." ? "Try again" : "Start battle"}</button>
        </div>
        <section className="panel goals" aria-label="Goals">
          <h3>Goals</h3>
          {description && <div>{description}</div>}
          <div><Icon name="flag" />Win: {text.win}</div>
          <div><Icon name="loss" />Lose: {text.lose || "all allies are out"}</div>
        </section>
        {error && <div role="alert">{error}</div>}
      </section>
    </div>
  </main>;
}
