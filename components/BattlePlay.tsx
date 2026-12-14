"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import BattleSummary from "./BattleSummary";
import { useCallback, useEffect, useState } from "react";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { attackUnit } from "../src/engine/core/combat";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import {
  type BattleState, isInBattle, deselect, endPhase, selectUnit, waitUnit,
} from "../src/engine/core/battleState";

const BattleGrid = dynamic(() => import("./BattleGrid"), {
  ssr: false,
});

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

  const onTile = useCallback((column: number, row: number) => {
    setState(current => {
      if (current?.phase !== "ally" || current.outcome) return current;
      const moved = moveUnit(current, column, row);
      if (moved !== current) return moved;
      const unit = current.units.find(unit =>
        isInBattle(unit) && unit.column === column && unit.row === row
      );
      if (unit) {
        const attacked = attackUnit(current, unit.id);
        if (attacked !== current) return attacked;
      }
      return unit?.faction === "ally" ? selectUnit(current, unit.id) : deselect(current);
    });
  }, []);

  useEffect(() => {
    if (state?.phase !== "enemy" || state.outcome) return;
    const timer = window.setTimeout(() => {
      const next = nextEnemyAction(state);
      setState(next === state ? endPhase(state) : next);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <main className="battle">
      <header>
        <Link href="/battle">Battles</Link>
        <h1>{title}</h1>
      </header>
      <BattleGrid state={state} onTile={onTile} />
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
              <div className="unit-info" style={{ minHeight: selected ? undefined : "auto" }}>
                {selected ? (
                  <>
                    <div>{selected.name} · HP {selected.hp}/{selected.maxHp}{selected.hasMoved && " · Moved"}</div>
                    <div>Attack {selected.stats.attack} · Defense {selected.stats.defense} · Move {selected.stats.move} · Range {selected.stats.range}</div>
                  </>
                ) : state.phase === "ally" && "Tap an ally to select it."}
              </div>
            </>
          )}
          <div aria-live="polite">{latestEvent(state)}</div>
          {state.outcome && (
            <div className="actions" style={{ marginTop: "0.5rem" }}>
              <button onClick={() => setState(initialState)}>Restart battle</button>
            </div>
          )}
          {state.outcome && <BattleSummary state={state} />}
          <div className="actions">
            <button disabled={!!state.outcome || !selected?.hasMoved} onClick={() => setState(undoMove(state))}>Undo move</button>
            <button disabled={!!state.outcome || !selected} onClick={() => setState(waitUnit(state))}>Wait</button>
            <button disabled={!!state.outcome || state.phase !== "ally"} onClick={() => setState(endPhase(state))}>End turn</button>
          </div>
        </section>
      )}
      <div className="status" role="status">
        {messages.map((message, index) => <div key={index}>{message}</div>)}
      </div>
    </main>
  );
}
