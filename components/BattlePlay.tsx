"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import BattleSummary from "./BattleSummary";
import { useEffect, useState } from "react";
import { nextEnemyAction } from "../src/engine/core/enemy";
import type { UnitFocus } from "../src/engine/scene/battle";
import { attackTargets, attackUnit, previewAttack } from "../src/engine/core/combat";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import {
  type BattleState, type BattleUnit, canUndoMove, isInBattle, deselect, endPhase, selectUnit, waitUnit,
} from "../src/engine/core/battleState";

const BattleGrid = dynamic(() => import("./BattleGrid"), {
  ssr: false,
});

function remainingActions(state: BattleState, unit: BattleUnit) {
  if (unit.hasMoved) {
    return attackTargets(state, unit.id).length ? "Can attack" : "Wait or undo move";
  }
  if (!reachableTiles(state, unit.id).length) {
    return attackTargets(state, unit.id).length ? "Can attack" : "Can wait";
  }
  return unit.hasAttacked ? "Can move" : "Can move and attack";
}

function latestEvent(state: BattleState) {
  // The heading shows the outcome. Keep the event that caused it visible.
  const event = state.log.at(state.outcome ? -2 : -1);
  if (!event || event.type === "outcome") return null;
  if (event.type === "fled") {
    const unit = state.units.find(unit => unit.id === event.unitId)!;
    return `${unit.name} fled the battle`;
  }
  const attacker = state.units.find(unit => unit.id === event.attackerId)!;
  const target = state.units.find(unit => unit.id === event.targetId)!;
  if (event.defeated) return `${attacker.name} defeated ${target.name}`;
  return `${attacker.name} hit ${target.name} for ${event.damage} (${event.targetHpAfter} HP left)`;
}

function goals(state: BattleState, side: "win" | "lose") {
  return state.objectives[side].map(goal => {
    if (goal.type === "survive_turns") return `survive until the end of turn ${goal.turns}`;
    if (goal.type === "defeat_all") {
      return side === "win" ? "defeat all enemies" : "all allies are out";
    }
    const name = state.units.find(unit => unit.id === goal.target_id)!.name;
    if (goal.type === "unit_dies") return `${name} is defeated`;
    return side === "win" ? `defeat ${name}` : `${name} is defeated or flees`;
  }).join(" or ");
}

type Props = {
  title: string;
  initialState: BattleState | null;
  messages: string[];
};

export default function BattlePlay({ title, initialState, messages }: Props) {
  const [state, setState] = useState(initialState);
  const selected = state?.units.find(unit => unit.id === state.selectedUnitId);

  const [focus, setFocus] = useState<UnitFocus>(null);
  const focused = state?.units.find(unit => unit.id === focus?.id);
  const inspecting = focus?.kind === "inspect";
  const shown = inspecting ? focused : selected;
  const preview = state && selected && focused && focus?.kind === "pending"
    ? previewAttack(state, selected.id, focused.id) : null;

  function apply(next: BattleState | null) {
    setFocus(null);
    setState(next);
  }

  function onTile(column: number, row: number) {
    if (state?.phase !== "ally" || state.outcome) return;
    const unit = state.units.find(unit =>
      isInBattle(unit) && unit.column === column && unit.row === row
    );
    if (!unit) {
      if (preview) return setFocus(null);
      const moved = moveUnit(state, column, row);
      return apply(moved === state ? deselect(state) : moved);
    }
    if (selected && previewAttack(state, selected.id, unit.id)) {
      if (preview && focused === unit) return apply(attackUnit(state, unit.id));
      return setFocus({ kind: "pending", id: unit.id });
    }
    const next = selectUnit(state, unit.id);
    if (next !== state) return apply(next);
    setFocus({ kind: "inspect", id: unit.id });
  }

  useEffect(() => {
    if (state?.phase !== "enemy" || state.outcome) return;
    const timer = window.setTimeout(() => {
      const next = nextEnemyAction(state);
      setState(next === state ? endPhase(state) : next);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <main className="battle" onClick={event => {
      if (!(event.target as Element).closest(".grid, button:enabled")) setFocus(null);
    }}>
      <header>
        <Link href="/battle">Battles</Link>
        <h1>{title}</h1>
      </header>
      <BattleGrid state={state} focus={focus} onTile={onTile} />
      {state && (
        <section className="turn-panel">
          {state.outcome ? (
            <h2 aria-live="polite" style={{ margin: 0 }}>
              {state.outcome === "victory" ? "Victory" : "Defeat"}
            </h2>
          ) : (
            <>
              <strong aria-live="polite">
                Turn {state.turn} · {state.phase === "ally" ? "Ally" : "Enemy"} phase
              </strong>
              <div style={{ fontSize: "0.875rem" }}>
                <div>Win: {goals(state, "win")}</div>
                <div>Lose: {goals(state, "lose") || "all allies are out"}</div>
              </div>
              {preview && selected && focused ? (
                <div className="attack-preview">
                  <div aria-live="polite">
                    {selected.name} attacks {focused.name}: {preview.damage} damage
                    {preview.defeats ? ", defeats it" : ` (${focused.hp} to ${preview.targetHpAfter} HP)`}
                  </div>
                  <div className="actions">
                    <button onClick={() => apply(attackUnit(state, focused.id))}>Attack</button>
                  </div>
                </div>
              ) : (
                <div className="unit-info" aria-live="polite" style={{ minHeight: shown ? undefined : "auto" }}>
                  {shown ? (
                    <>
                      <div>
                        {inspecting && "Inspecting "}{shown.name} · HP {shown.hp}/{shown.maxHp}
                        {!inspecting && shown.hasMoved && " · Moved"}
                      </div>
                      {!inspecting && <strong>{remainingActions(state, shown)}</strong>}
                      <div>Attack {shown.stats.attack} · Defense {shown.stats.defense} · Move {shown.stats.move} · Range {shown.stats.range}</div>
                    </>
                  ) : state.phase === "ally" && "Tap an ally to select it or an enemy to inspect."}
                </div>
              )}
            </>
          )}
          <div aria-live="polite">{latestEvent(state)}</div>
          {state.outcome && (
            <div className="actions" style={{ marginTop: "0.5rem" }}>
              <button onClick={() => apply(initialState)}>Restart battle</button>
            </div>
          )}
          {state.outcome && <BattleSummary state={state} />}
          <div className="actions">
            <button disabled={!!state.outcome || !selected || !canUndoMove(selected)} onClick={() => apply(undoMove(state))}>Undo move</button>
            <button disabled={!!state.outcome || !selected} onClick={() => apply(waitUnit(state))}>Wait</button>
            <button disabled={!!state.outcome || state.phase !== "ally"} onClick={() => apply(endPhase(state))}>End turn</button>
          </div>
        </section>
      )}
      <div className="status" role="status">
        {messages.map((message, index) => <div key={index}>{message}</div>)}
      </div>
    </main>
  );
}
