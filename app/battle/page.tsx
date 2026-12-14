"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import skirmish from "../../data/battles/test_skirmish.json";
import { moveUnit, undoMove } from "../../src/engine/core/movement";
import { GRID, placeUnits } from "../../src/engine/core/placeUnits";
import {
  type BattleState, createBattleState, deselect, endPhase, selectUnit, waitUnit,
} from "../../src/engine/core/battleState";
import { validateBattleConfig } from "../../src/translate/battleConfig";
import { loadRegistries } from "../../src/translate/registries";

const BattleGrid = dynamic(() => import("../../components/BattleGrid"), {
  ssr: false,
});

function prepareBattle(): { state: BattleState | null; messages: string[] } {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) return { state: null, messages: result.errors };

  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) return { state: null, messages: [placement.error, ...result.warnings] };

  const state = createBattleState(result.config, placement.positions, loadRegistries().roster);
  return { state, messages: [`Battle config OK: ${state.units.length} units`, ...result.warnings] };
}

const battle = prepareBattle();

export default function BattleTest() {
  const [state, setState] = useState(battle.state);
  const selected = state?.units.find(unit => unit.id === state.selectedUnitId);

  const onTile = useCallback((column: number, row: number) => {
    setState(current => {
      if (!current) return null;
      const moved = moveUnit(current, column, row);
      if (moved !== current) return moved;
      const unit = current.units.find(unit => unit.column === column && unit.row === row);
      return unit?.faction === "ally" ? selectUnit(current, unit.id) : deselect(current);
    });
  }, []);

  useEffect(() => {
    if (state?.phase !== "enemy") return;
    const timer = window.setTimeout(() => {
      setState(current => current?.phase === "enemy" ? endPhase(current) : current);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [state?.phase]);

  return (
    <main className="battle">
      <Link href="/">Home</Link>
      <BattleGrid state={state} onTile={onTile} />
      {state && (
        <section className="turn-panel">
          <strong aria-live="polite">
            Turn {state.turn} · {state.phase === "ally" ? "Ally" : "Enemy"} phase
          </strong>
          <div className="unit-info">
            {selected ? (
              <>
                <div>{selected.name} · HP {selected.hp}/{selected.maxHp}{selected.hasMoved && " · Moved"}</div>
                <div>Attack {selected.stats.attack} · Defense {selected.stats.defense} · Move {selected.stats.move} · Range {selected.stats.range}</div>
              </>
            ) : state.phase === "ally" && "Tap an ally to select it."}
          </div>
          <div className="actions">
            <button disabled={!selected?.hasMoved} onClick={() => setState(undoMove(state))}>Undo move</button>
            <button disabled={!selected} onClick={() => setState(waitUnit(state))}>Wait</button>
            <button disabled={state.phase !== "ally"} onClick={() => setState(endPhase(state))}>End turn</button>
          </div>
        </section>
      )}
      <div className="status" role="status">
        {battle.messages.map((message, index) => <div key={index}>{message}</div>)}
      </div>
    </main>
  );
}
