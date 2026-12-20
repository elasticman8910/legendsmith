"use client";

import dynamic from "next/dynamic";
import { ItemList, SkillList, SkillPanel, DownPanel, GameOver, keyDeath } from "./BattleSkills";
import { BattleActions, remainingActions } from "./BattleActions";
import { previewItem, previewSkill } from "../src/engine/core/skills";
import BattleBack from "./BattleBack";
import { Badge, Icon } from "./BattleIcon";
import { goals } from "./battleGoals";
import { latestEvent } from "./latestEvent";
import { attackDamageText, attackText, label, lethalText } from "../src/translate/battleWords";
import { summarizeBattle, type BattleSummary as Summary } from "../src/translate/battleSummary";
import BattleSummary from "./BattleSummary";
import { DOUBLE_TAP_MS, isDoubleTap, type GridTap } from "./gridTap";
import { useRef, useState } from "react";
import { attackDestination } from "../src/engine/core/boardReach";
import { useEnemyTurn } from "./useEnemyTurn";
import { actionTap } from "./actionTap";
import { ApproachBox, ChannelInfo, TargetBox } from "./ChannelPanels";
import { channelMarks } from "../src/engine/core/channel";
import { UnitDetails } from "./UnitDetails";
import AreaPanel from "./AreaPanel";
import { previewArea } from "../src/engine/core/area";
import type { UnitFocus } from "../src/engine/scene/battle";
import { attackOptions, attackUnit, previewAttack } from "../src/engine/core/combat";
import { arrivalRoutes, changeArrival, moveUnit, undoableUnit, undoMove } from "../src/engine/core/movement";
import {
  allAlliesFinished, waitUnitById, type BattleState, onBoard, deselect, endPhase, selectUnit,
} from "../src/engine/core/battleState";

const BattleGrid = dynamic(() => import("./BattleGrid"), { ssr: false });

type Props = {
  title: string;
  retry: () => void;
  initialState: BattleState | null;
  messages: string[];
  storyHref?: string;
  resultActions?: (summary: Summary, restart: () => void) => React.ReactNode;
};

export default function BattlePlay({ title, initialState, messages, storyHref, resultActions, retry }: Props) {
  const previousTap = useRef<GridTap | null>(null);
  const beforeApproach = useRef<BattleState | null>(null);
  const [state, setState] = useState(initialState);
  const [paused, setPaused] = useState(false);
  const flash = useEnemyTurn(state, paused, setState);
  const selected = state?.units.find(unit => unit.id === state.selectedUnitId);

  const [focus, setFocus] = useState<UnitFocus>(null);
  const focused = state?.units.find(unit => unit.id === focus?.id);
  const routing = focus?.kind === "route";
  const inspecting = focus?.kind === "inspect" || !!(routing && focus.inspected);
  const shown = routing && focus.inspected ? state?.units.find(u => u.id === focus.inspected)
    : inspecting || routing ? focused : selected;
  const marks = state ? channelMarks(state) : [];
  const mark = marks.find(m => m.caster.id === (focus?.kind === "mark" ? focus.id : shown?.id)) ??
    marks.find(m => m.followed === shown?.id) ??
    marks.find(m => shown && m.tiles.some(t => t.column === shown.column && t.row === shown.row));
  const ask = focus?.kind === "area" && state?.units.find(u => u.id === focus.ask);
  const approach = focus?.kind === "approach";
  const sheet = focus?.kind === "skills" || focus?.kind === "items";
  const area = focus?.kind === "area" && selected?.skills.find(skill => skill.id === focus.actionId);
  const cast = state && selected && focus?.kind === "area" && focus.centre
    ? previewArea(state, selected.id, focus.actionId, focus.centre, focus.follow) : null;
  const actionId = focus?.kind === "skill" || focus?.kind === "item" ? focus.actionId : null;
  const previewAction = focus?.kind === "item" ? previewItem : previewSkill;
  const actionPreview = state && actionId && focused ? previewAction(state, actionId, focused.id) : null;
  const List = focus?.kind === "items" ? ItemList : SkillList;
  const result = state?.outcome ? summarizeBattle(state) : null;
  const dead = state && keyDeath(state);
  const options = state && selected ? attackOptions(state, selected.id) : [];
  const aiming = approach || !!area || !!actionId || focus?.kind === "attack" || focus?.kind === "shortcut";
  const preview = state && selected && focused && aiming && !actionId
    ? previewAttack(state, selected.id, focused.id) : null;

  const finished = state?.phase === "ally" && !state.outcome && allAlliesFinished(state);
  const event = state?.log.at(state.outcome ? -2 : -1);
  const actorId = event?.type === "cast" ? event.casterId : event?.type === "attack" ? event.attackerId
    : event?.type === "stealth" || event?.type === "recovery" || event?.type === "recovered"
    || event?.type === "fled" || (event?.type === "heal" && event.healed !== undefined) ? event.unitId : null;
  const actor = state?.units.find(unit => unit.id === actorId);
  function apply(next: BattleState | null, showMove = false) {
    const arrival = showMove && next ? arrivalRoutes(next) : null;
    setState(next);
    setFocus(arrival && { kind: "route", id: arrival.unit.id, route: arrival.route, alternatives: arrival.alternatives });
  }
  function onTile(column: number, row: number) {
    if (sheet || ask || approach || state?.phase !== "ally" || state.outcome) return;
    if (routing) {
      const changed = changeArrival(state, { column, row });
      if (changed !== state) {
        previousTap.current = null;
        return apply(changed, true);
      }
    }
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
        beforeApproach.current = state;
        setState(moveUnit(state, destination.column, destination.row));
        return setFocus({ kind: "approach", id: unit.id });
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
      const touched = marks.find(m => m.tiles.some(t => t.column === column && t.row === row));
      if (moved !== state) return apply(moved, true);
      if (touched) return setFocus({ kind: "mark", id: touched.caster.id });
      if (!routing) return apply(deselect(state));
      return;
    }
    if (unit.faction === "enemy" && canAim) {
      if (preview && focused === unit) return apply(attackUnit(state, unit.id));
      return setFocus({ kind: "shortcut", id: unit.id });
    }
    if (unit === selected && unit.hasMoved) {
      if (routing && focus.inspected) setFocus({ ...focus, inspected: undefined });
      return;
    }
    const next = selectUnit(state, unit.id);
    if (next !== state) return apply(next);
    setFocus(routing ? { ...focus, inspected: unit.id } : { kind: "inspect", id: unit.id });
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
          {dead && <GameOver unit={dead} storyHref={storyHref} retry={retry} />}
          {finished && (
            <section className="turn-prompt" style={routing && focused ? { top: focused.row < 5 ? "82%" : "18%" } : undefined} aria-label="End of turn">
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
                {ask && area && focus?.kind === "area" ? (
                  <TargetBox focus={focus} skill={area} unit={ask} choose={setFocus} />
                ) : approach && selected && focused && preview ? (
                  <ApproachBox user={selected} target={focused} preview={preview}
                    attack={() => apply(attackUnit(state, focused.id))} back={() => apply(beforeApproach.current)} />
                ) : area ? <AreaPanel skill={area} preview={cast} /> : actionId && selected ? (
                  <SkillPanel state={state} user={selected} item={focus?.kind === "item"} actionId={actionId} preview={actionPreview} />
                ) : mark && !aiming && !shown ? (
                  <ChannelInfo mark={mark} state={state} />
                ) : shown?.downed && !aiming ? (
                  <DownPanel unit={shown} state={state} />
                ) : preview && selected && focused ? (
                  <div className={preview.friendly ? "attack-preview warning" : "attack-preview"} aria-live="polite">
                    {preview.friendly && <strong><Icon name="warning" />Warning: an ally will be hit! </strong>}
                    <div>
                      {attackText(label(selected.name), label(focused.name), label(preview.hit.name), preview.hit !== focused)}
                      {`: ${attackDamageText(preview)}`}
                      {preview.secondDamage && preview.defeats ? " (0 HP left)" : null}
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
                      <UnitDetails unit={shown} phase={state.phase} inspecting={inspecting}
                        routeHint={routing && focus.alternatives.length > 0}
                        actions={!inspecting && selected ? remainingActions(state, shown, options.length > 0) : undefined} />
                    ) : finished ? "All units have acted." : state.phase === "ally" && "Tap an ally to select it or an enemy to inspect."}
                  </div>
                )}
                {approach || ask ? null : aiming ? (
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
                  <BattleActions state={state} selected={selected} sheet={sheet}
                    canAttack={!!options.length} setFocus={setFocus} apply={apply} />
                )}
                {mark && !aiming && shown && <ChannelInfo mark={mark} state={state} />}
              </>
            )}
          </section>
        )}
        {sheet && state && selected && (
          <List user={selected} state={state} cancel={() => setFocus(null)}
            choose={actionId => {
              const skill = focus.kind === "skills" ? selected.skills.find(s => s.id === actionId) : undefined;
              if (skill?.effect.type === "recovery" || skill?.effect.type === "stealth") {
                return setFocus({ kind: "skill", id: selected.id, actionId });
              }
              if (skill?.area) {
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
            <div><h3>Latest</h3>{state === initialState && state.phase === "enemy"
              ? "The enemy is faster and moves first." : latestEvent(state) ?? "—"}</div>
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
              {resultActions ? result.ok && resultActions(result.summary, retry) : (
                <button onClick={retry}>
                  <Icon name="restart" />{state.outcome === "defeat" ? "Try again" : "Restart battle"}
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
