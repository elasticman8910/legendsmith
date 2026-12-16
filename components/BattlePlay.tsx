"use client";

import dynamic from "next/dynamic";
import { ItemList, SkillList, SkillPanel, DownPanel, GameOver, keyDeath } from "./BattleSkills";
import { itemOptions, skillOptions, previewItem, previewSkill } from "../src/engine/core/skills";
import BattleBack from "./BattleBack";
import { Badge, Icon } from "./BattleIcon";
import { goals } from "./battleGoals";
import { latestEvent } from "./latestEvent";
import { attackText, label, lethalText, objectName } from "../src/translate/battleWords";
import { summarizeBattle, type BattleSummary as Summary } from "../src/translate/battleSummary";
import BattleSummary from "./BattleSummary";
import { DOUBLE_TAP_MS, isDoubleTap, type GridTap } from "./gridTap";
import { useRef, useState } from "react";
import { attackDestination } from "../src/engine/core/boardReach";
import { useEnemyTurn } from "./useEnemyTurn";
import { actionTap } from "./actionTap";
import AreaPanel from "./AreaPanel";
import { previewArea } from "../src/engine/core/area";
import type { UnitFocus } from "../src/engine/scene/battle";
import { attackOptions, attackUnit, previewAttack } from "../src/engine/core/combat";
import { moveUnit, reachableTiles, undoableUnit, undoMove } from "../src/engine/core/movement";
import {
  allAlliesFinished, waitUnitById, type BattleState, type BattleUnit, onBoard, deselect, endPhase, selectUnit, waitUnit,
} from "../src/engine/core/battleState";

const BattleGrid = dynamic(() => import("./BattleGrid"), {
  ssr: false,
});

function remainingActions(state: BattleState, unit: BattleUnit, canAttack: boolean) {
  if (!canAttack && state.bag.some(i => itemOptions(state, unit.id, i.id).length)) {
    return unit.hasMoved || !reachableTiles(state, unit.id).length ? "Can use item" : "Move + act";
  }
  if (unit.hasMoved) {
    return canAttack ? "Can act" : "Can use skill";
  }
  if (!reachableTiles(state, unit.id).length) {
    if (canAttack) return "Can attack";
    return unit.skills.some(s => skillOptions(state, unit.id, s.id).length) ? "Can use skill" : "Can wait";
  }
  return unit.hasAttacked ? "Can move" : "Move + act";
}

type Props = {
  title: string;
  initialState: BattleState | null;
  messages: string[];
  storyHref?: string;
  resultActions?: (summary: Summary, restart: () => void) => React.ReactNode;
};

export default function BattlePlay({ title, initialState, messages, storyHref, resultActions }: Props) {
  const previousTap = useRef<GridTap | null>(null);
  const [state, setState] = useState(initialState);
  const [paused, setPaused] = useState(false);
  const flash = useEnemyTurn(state, paused, setState);
  const selected = state?.units.find(unit => unit.id === state.selectedUnitId);

  const [focus, setFocus] = useState<UnitFocus>(null);
  const focused = state?.units.find(unit => unit.id === focus?.id);
  const inspecting = focus?.kind === "inspect";
  const shown = inspecting ? focused : selected;
  const sheet = focus?.kind === "skills" || focus?.kind === "items";
  const area = focus?.kind === "area" && selected?.skills.find(skill => skill.id === focus.actionId);
  const cast = state && selected && focus?.kind === "area" && focus.centre
    ? previewArea(state, selected.id, focus.actionId, focus.centre) : null;
  const actionId = focus?.kind === "skill" || focus?.kind === "item" ? focus.actionId : null;
  const previewAction = focus?.kind === "item" ? previewItem : previewSkill;
  const actionPreview = state && actionId && focused ? previewAction(state, actionId, focused.id) : null;
  const List = focus?.kind === "items" ? ItemList : SkillList;
  const result = state?.outcome ? summarizeBattle(state) : null;
  const dead = state && keyDeath(state);
  const options = state && selected ? attackOptions(state, selected.id) : [];
  const aiming = !!area || !!actionId || focus?.kind === "attack" || focus?.kind === "shortcut";
  const preview = state && selected && focused && aiming && !actionId
    ? previewAttack(state, selected.id, focused.id) : null;

  const finished = state?.phase === "ally" && !state.outcome && allAlliesFinished(state);
  const event = state?.log.at(state.outcome ? -2 : -1);
  const actorId = event?.type === "cast" ? event.casterId : event?.type === "attack" ? event.attackerId
    : event?.type === "fled" ? event.unitId : null;
  const actor = state?.units.find(unit => unit.id === actorId);

  function apply(next: BattleState | null) {
    setFocus(null);
    setState(next);
  }

  function onTile(column: number, row: number) {
    if (sheet || state?.phase !== "ally" || state.outcome) return;
    if (focus?.kind === "skill" || focus?.kind === "item" || focus?.kind === "area") {
      const next = actionTap(state, focus, { column, row });
      previousTap.current = next.previousTap;
      setState(next.state);
      return setFocus(next.focus);
    }
    const unit = state.units.find(u => onBoard(u) && u.column === column && u.row === row);
    const tap = { column, row, time: performance.now() };
    const double = isDoubleTap(previousTap.current, tap, DOUBLE_TAP_MS);
    // A tap that cancels targeting must never start a wait gesture.
    previousTap.current = aiming ? null : tap;
    // The first tap may have opened a shortcut preview of an intercepted shot.
    if (double && unit?.faction === "enemy" && selected && focus?.kind !== "attack") {
      const destination = attackDestination(state, unit.id);
      if (destination) {
        previousTap.current = null;
        setState(moveUnit(state, destination.column, destination.row));
        return setFocus({ kind: "shortcut", id: unit.id });
      }
    }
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

  return (
    <main className="battle" onClick={event => {
      if ((event.target as Element).closest("button")) previousTap.current = null;
      if (!aiming && !sheet && !(event.target as Element).closest(".grid, button")) setFocus(null);
    }}>
      <header>
        <BattleBack storyHref={storyHref} outcome={state?.outcome} pause={setPaused} />
        <h1>{title}</h1>
        {state && (
          <div className="turn" aria-live="polite">
            Turn {state.turn} - {state.outcome ? "Battle over" : (
              <strong className={state.phase}>{state.phase === "ally" ? "Ally" : "Enemy"} phase</strong>
            )}
          </div>
        )}
      </header>
      <div className="battle-stage">
        <div className="grid-frame">
          <BattleGrid state={state} focus={flash ? { kind: "flash", id: null, event: flash } : focus} onTile={onTile} />
          {dead && <GameOver unit={dead} storyHref={storyHref} retry={() => apply(initialState)} />}
          {finished && (
            <section className="turn-prompt" aria-label="End of turn">
              <h2 aria-live="polite"><Icon name="crest" />All units have acted</h2>
              <div className="actions">
                <button className="primary" onClick={() => apply(endPhase(state))}>
                  <Icon name="flag" />End turn
                </button>
                <button disabled={!undoableUnit(state)} onClick={() => apply(undoMove(state))}>
                  <Icon name="undo" />Undo last
                </button>
              </div>
            </section>
          )}
        </div>
        {state && (
          <section className="turn-panel">
            {state.outcome ? (
              <h2 aria-live="polite">
                {state.outcome === "victory" ? "Victory" : "Defeat"}
              </h2>
            ) : (
              <>
                {area ? <AreaPanel skill={area} preview={cast} /> : actionId && selected ? (
                  <SkillPanel state={state} user={selected} item={focus?.kind === "item"} actionId={actionId} preview={actionPreview} />
                ) : shown?.downed && !aiming ? (
                  <DownPanel unit={shown} turn={state.turn} />
                ) : preview && selected && focused ? (
                  <div className={preview.friendly ? "attack-preview warning" : "attack-preview"} aria-live="polite">
                    {preview.friendly && <strong><Icon name="warning" />Warning: an ally will be hit! </strong>}
                    <div>
                      {attackText(label(selected.name), label(focused.name), label(preview.hit.name), preview.hit !== focused)}
                      {`: ${preview.damage} damage`}
                      {preview.defeats
                        ? ", " + lethalText(selected.name, preview.hit.name, state.rules.defeat_rule === "downed", preview.hit.downCount)
                        : ` (${preview.hit.hp} to ${preview.targetHpAfter} HP)`}
                    </div>
                    {!preview.friendly && (
                      <div className="damage-bar" aria-hidden="true">
                        <span style={{ width: preview.targetHpAfter / preview.hit.maxHp * 100 + "%" }} />
                        <span style={{ width: (preview.hit.hp - preview.targetHpAfter) / preview.hit.maxHp * 100 + "%" }} />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="unit-info" aria-live="polite">
                    {aiming ? (
                      <>Choose a marked target.<br />Red brackets: enemy · Amber dashes: ally</>
                    ) : shown ? (
                      <>
                        <Badge unit={shown} />
                        <div>
                          <div>
                            {inspecting ? "Inspecting " + objectName(label(shown.name)) : label(shown.name)} · HP {shown.hp}/{shown.maxHp}
                            {!inspecting && shown.hasMoved && " · Moved"}
                            {!inspecting && <strong> · {remainingActions(state, shown, options.length > 0)}</strong>}
                          </div>
                          {shown.downCount < 3 && <div>Down count {shown.downCount} of 3{shown.downCount === 1 && " · next fall is death"}</div>}
                          <div className="stats">Atk {shown.stats.attack} · Def {shown.stats.defense} · Move {shown.stats.move} · Range {shown.stats.range}</div>
                        </div>
                      </>
                    ) : finished ? "All units have acted." : state.phase === "ally" && "Tap an ally to select it or an enemy to inspect."}
                  </div>
                )}
                {aiming ? (
                  <div className="actions">
                    <button className={cast?.friendly || preview?.friendly || actionPreview?.friendly ? "caution" : "primary"} disabled={!cast && !preview && !actionPreview}
                      onClick={() => apply(cast?.result ?? actionPreview?.result ?? attackUnit(state, focused!.id))}>
                      <Icon name="confirm" />Confirm
                    </button>
                    <button onClick={() => setFocus(null)}>
                      <Icon name="cancel" />Cancel
                    </button>
                  </div>
                ) : (
                  <div className="actions battle-actions" inert={sheet}>
                    <button className={!sheet && options.length ? "primary" : ""} disabled={!options.length} onClick={() => setFocus({ kind: "attack", id: null })}>
                      <Icon name="attack" />Attack
                    </button>
                    <button disabled={!selected?.skills.length} onClick={() => setFocus({ kind: "skills", id: null })}>
                      <Icon name="skills" />Skills
                    </button>
                    <button disabled={!selected || !state.bag.length} onClick={() => setFocus({ kind: "items", id: null })}>
                      <Icon name="items" />Items
                    </button>
                    <button disabled={!selected} onClick={() => apply(waitUnit(state))}>
                      <Icon name="wait" />Wait
                    </button>
                    <button disabled={!undoableUnit(state)} onClick={() => apply(undoMove(state))}>
                      <Icon name="undo" />Undo
                    </button>
                    <button disabled={state.phase !== "ally"} onClick={() => apply(endPhase(state))}>
                      <Icon name="flag" />End turn
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}
        {sheet && state && selected && (
          <List user={selected} state={state} cancel={() => setFocus(null)}
            choose={actionId => {
              if (focus.kind === "skills" && selected.skills.find(s => s.id === actionId)?.area) {
                return setFocus({ kind: "area", id: null, actionId, centre: null });
              }
              setFocus({ kind: focus.kind === "items" ? "item" : "skill", id: null, actionId });
            }} />
        )}
      </div>
      {state && (
        <section className="turn-panel">
          <section className="panel event" aria-label="Latest event" aria-live="polite">
            {actor && <Badge unit={actor} />}
            <div><h3>Latest</h3>{latestEvent(state) ?? "—"}</div>
          </section>
          {!state.outcome && (
            <section className="panel goals" aria-label="Goals">
              <h3>Goals</h3>
              <div><Icon name="flag" />Win: {goals(state, "win")}</div>
              <div><Icon name="loss" />Lose: {goals(state, "lose") || "all allies are out"}</div>
            </section>
          )}
          {result && !dead && (
            <div className="actions">
              {resultActions ? result.ok && resultActions(result.summary, () => apply(initialState)) : (
                <button onClick={() => apply(initialState)}>
                  <Icon name="restart" />Restart battle
                </button>
              )}
            </div>
          )}
          {result && <BattleSummary state={state} result={result} />}
        </section>
      )}
      <div className="status" role="status">
        {messages.map((message, index) => <div key={index}>{message}</div>)}
      </div>
    </main>
  );
}
