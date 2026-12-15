"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import BattleSummary from "./BattleSummary";
import { DOUBLE_TAP_MS, isDoubleTap, type GridTap } from "./gridTap";
import { useEffect, useRef, useState } from "react";
import { nextEnemyAction } from "../src/engine/core/enemy";
import type { UnitFocus } from "../src/engine/scene/battle";
import { attackOptions, attackUnit, previewAttack } from "../src/engine/core/combat";
import { moveUnit, reachableTiles, undoableUnit, undoMove } from "../src/engine/core/movement";
import {
  allAlliesFinished, waitUnitById, type BattleState, type BattleUnit, isInBattle, deselect, endPhase, selectUnit, waitUnit,
} from "../src/engine/core/battleState";

const BattleGrid = dynamic(() => import("./BattleGrid"), {
  ssr: false,
});

function remainingActions(state: BattleState, unit: BattleUnit, canAttack: boolean) {
  if (unit.hasMoved) {
    return canAttack ? "Can attack" : "Wait or undo";
  }
  if (!reachableTiles(state, unit.id).length) {
    return canAttack ? "Can attack" : "Can wait";
  }
  return unit.hasAttacked ? "Can move" : "Move + attack";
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
  const previousTap = useRef<GridTap | null>(null);
  const [state, setState] = useState(initialState);
  const selected = state?.units.find(unit => unit.id === state.selectedUnitId);

  const [focus, setFocus] = useState<UnitFocus>(null);
  const focused = state?.units.find(unit => unit.id === focus?.id);
  const inspecting = focus?.kind === "inspect";
  const shown = inspecting ? focused : selected;
  const options = state && selected ? attackOptions(state, selected.id) : [];
  const aiming = focus?.kind === "attack" || focus?.kind === "shortcut";
  const preview = state && selected && focused && aiming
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
    const tap = { column, row, time: performance.now() };
    const double = isDoubleTap(previousTap.current, tap, DOUBLE_TAP_MS);
    // A tap that cancels targeting must never start a wait gesture.
    previousTap.current = aiming ? null : tap;
    if (double && !aiming && unit?.faction === "ally") {
      const waited = waitUnitById(state, unit.id);
      if (waited !== state) {
        previousTap.current = null;
        return apply(waited);
      }
    }
    if (aiming && unit === selected) return setFocus(null);
    const canAim = unit && options.some(option => option.aimed === unit);
    if (focus?.kind === "attack") {
      if (!canAim) return setFocus({ kind: "attack", id: null });
      if (focused === unit) return apply(attackUnit(state, unit.id));
      return setFocus({ kind: "attack", id: unit.id });
    }
    if (!unit) {
      if (preview) return setFocus(null);
      const moved = moveUnit(state, column, row);
      return apply(moved === state ? deselect(state) : moved);
    }
    if (unit.faction === "enemy" && canAim) {
      if (preview && focused === unit) return apply(attackUnit(state, unit.id));
      return setFocus({ kind: "shortcut", id: unit.id });
    }
    if (unit === selected && unit.hasMoved) return;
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
      if ((event.target as Element).closest("button")) previousTap.current = null;
      if (!aiming && !(event.target as Element).closest(".grid, button:enabled")) setFocus(null);
    }}>
      <header>
        <Link href="/battle">Battles</Link>
        <h1>{title}</h1>
      </header>
      <div className="grid-frame">
        <BattleGrid state={state} focus={focus} onTile={onTile} />
        {state?.phase === "ally" && !state.outcome && allAlliesFinished(state) && (
          <section className="turn-prompt" aria-label="End of turn">
            <strong aria-live="polite">All units have acted</strong>
            <div className="actions">
              <button onClick={() => apply(endPhase(state))}>End turn</button>
              <button disabled={!undoableUnit(state)} onClick={() => apply(undoMove(state))}>Undo last</button>
            </div>
          </section>
        )}
      </div>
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
              {preview && selected && focused ? (
                <div className={preview.friendly ? "attack-preview warning" : "attack-preview"} aria-live="polite">
                  {preview.friendly && <strong>Warning: an ally will be hit! </strong>}
                  {preview.hit === focused
                    ? `${selected.name} attacks ${focused.name}`
                    : `${selected.name}'s shot at ${focused.name} will hit ${preview.hit.name} instead`}
                  {`: ${preview.damage} damage`}
                  {preview.defeats ? ", defeats it" : ` (${preview.hit.hp} to ${preview.targetHpAfter} HP)`}
                </div>
              ) : (
                <div className="unit-info" aria-live="polite">
                  {aiming ? (
                    <>Choose an outlined target.<br />Orange: enemy · Blue: ally</>
                  ) : shown ? (
                    <>
                      <div>
                        {inspecting && "Inspecting "}{shown.name} · HP {shown.hp}/{shown.maxHp}
                        {!inspecting && shown.hasMoved && " · Moved"}
                        {!inspecting && <strong> · {remainingActions(state, shown, options.length > 0)}</strong>}
                      </div>
                      <div>Atk {shown.stats.attack} · Def {shown.stats.defense} · Move {shown.stats.move} · Range {shown.stats.range}</div>
                    </>
                  ) : state.phase === "ally" && "Tap an ally to select it or an enemy to inspect."}
                </div>
              )}
              {aiming ? (
                <div className="actions">
                  <button disabled={!preview} onClick={() => focused && apply(attackUnit(state, focused.id))}>Confirm</button>
                  <button onClick={() => setFocus(null)}>Cancel</button>
                </div>
              ) : (
                <div className="actions">
                  <button disabled={!options.length} onClick={() => setFocus({ kind: "attack", id: null })}>Attack</button>
                  <button disabled={!selected} onClick={() => apply(waitUnit(state))}>Wait</button>
                  <button disabled={!undoableUnit(state)} onClick={() => apply(undoMove(state))}>Undo</button>
                  <button disabled={state.phase !== "ally"} onClick={() => apply(endPhase(state))}>End turn</button>
                </div>
              )}
              <div className="goals">
                <div>Win: {goals(state, "win")}</div>
                <div>Lose: {goals(state, "lose") || "all allies are out"}</div>
              </div>
            </>
          )}
          <div aria-live="polite">{latestEvent(state)}</div>
          {state.outcome && (
            <div className="actions" style={{ marginTop: "0.5rem" }}>
              <button onClick={() => apply(initialState)}>Restart battle</button>
            </div>
          )}
          {state.outcome && <BattleSummary state={state} />}
        </section>
      )}
      <div className="status" role="status">
        {messages.map((message, index) => <div key={index}>{message}</div>)}
      </div>
    </main>
  );
}
