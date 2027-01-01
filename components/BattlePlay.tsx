"use client";

import type { BattleTalk } from "../src/story/lineupBattle";
import { useBattleTalk } from "./battleTalk";
import DialogueBox from "./DialogueBox";
import { canBoard, canMount, dismount, dropSquares, mount } from "../src/engine/core/riding";
import dynamic from "next/dynamic";
import { ActionSheet, SkillPanel, DispelPanel, DownPanel, GameOver, keyDeath } from "./BattleSkills";
import { EndTurnQuestion, unfinishedCount } from "./EndTurn";
import { BattleActions, remainingActions } from "./BattleActions";
import { previewDispel, previewItem, previewSkill } from "../src/engine/core/skills";
import { BattleMenu, useBoardView, useBattleSettings } from "./BattleBack";
import { Cursor, DirectionPad, useCursor } from "./DirectionPad";
import { Badge, Icon } from "./BattleIcon";
import { goals } from "./battleGoals";
import { latestEvent } from "./latestEvent";
import { AttackPanel } from "./AttackPanel";
import { ShieldAim, ShieldChoice } from "./Shield";
import { chooseRune, raiseShield } from "../src/engine/core/shield";
import { summarizeBattle, type BattleSummary as Summary } from "../src/translate/battleSummary";
import BattleSummary from "./BattleSummary";
import { moveAfterAction, autoRuneChoice, allyDoubleTap, DOUBLE_TAP_MS, isDoubleTap, shieldTap } from "./gridTap";
import { useCallback, useEffect, useRef, useState } from "react";
import { attackDestination } from "../src/engine/core/boardReach";
import { useEnemyTurn } from "./useEnemyTurn";
import { rubbleAt } from "../src/engine/core/rubble";
import { previewRubble, rubbleTargets } from "../src/engine/core/rubbleAttack";
import { actionTap, attackTap, targetGesture, cancelAction, confirmAction, type TargetTap } from "./actionTap";
import { ApproachBox, ChannelInfo, TargetBox } from "./ChannelPanels";
import { atIllusion } from "../src/engine/core/ice";
import { channelMarks } from "../src/engine/core/channel";
import { UnitDetails } from "./UnitDetails";
import { AreaHits, HitRow } from "./AreaHits";
import { ReachButton, showReach } from "./Reach";
import AreaPanel from "./AreaPanel";
import { previewArea } from "../src/engine/core/area";
import type { PlaybackControl } from "../src/engine/scene/playback";
import type { UnitFocus } from "../src/engine/scene/battle";
import { attackOptions, attackUnit, previewAttack } from "../src/engine/core/combat";
import { moveUnit, undoableUnit, undoMove } from "../src/engine/core/movement";
import {
  allAlliesFinished, waitUnit, type BattleState, type Tile, onBoard, deselect, endPhase, selectUnit,
} from "../src/engine/core/battleState";

import { MoveWarning, SummonPreview, leashWarnings } from "./Summon";
import { previewSummon } from "../src/engine/core/summon";

const BattleGrid = dynamic(() => import("./BattleGrid"), { ssr: false });

type Props = {
  title: string; storyId?: string; talk?: BattleTalk; description?: string;
  retry: () => void;
  initialState: BattleState | null;
  messages: string[];
  storyHref?: string;
  questReturn?: (summary: Summary) => void;
  resultActions?: (summary: Summary, restart: () => void) => React.ReactNode;
};

export default function BattlePlay({ questReturn, title, storyId, talk, description, initialState, messages, storyHref, resultActions, retry }: Props) {
  const settings = useBattleSettings();
  const view = useBoardView();
  const previousTap = useRef<TargetTap | null>(null);
  const beforeApproach = useRef<BattleState | null>(null);
  const [state, updateState] = useState(initialState);
  // An action can also release a spell or trigger a passive after the exit.
  // Keep its log boundary through selection changes and camera updates.
  const logged = state?.log.length ?? 0;
  const [start, setStart] = useState(0);
  const setState = useCallback((next: BattleState | null) => {
    if (next && next.log.length !== logged) setStart(Math.min(logged, next.log.length));
    updateState(next);
  }, [logged]);
  const { cursor, point } = useCursor(state, settings.pad.enabled && !(view.diamonds && state?.outcome));
  const [menuOpen, setPaused] = useState(false);
  const [endCount, setEndCount] = useState(0);
  const paused = menuOpen || endCount > 0;
  const [playback, ready] = useState<PlaybackControl | null>(null);
  const speech = useBattleTalk(state, talk, playback);
  const blocked = paused || speech.active;
  useEnemyTurn(state, blocked, setState, playback);
  const selected = state?.units.find(unit => unit.id === state.selectedUnitId);

  const [focus, setFocus] = useState<UnitFocus>(null);
  const action = focus?.kind === "area" || focus?.kind === "skill" || focus?.kind === "item" ? focus : null;
  const [warning, setWarning] = useState<{ warnings: string[]; next: BattleState; focus: UnitFocus } | null>(null);
  function propose(next: BattleState | null, focus: UnitFocus) {
    const moved = next?.units.find(u => u.id === selected?.id);
    if (next && state && selected && !selected.hasMoved && moved?.hasMoved &&
        (moved.column !== selected.column || moved.row !== selected.row)) {
      const warnings = leashWarnings(state, selected, moved);
      if (warnings.length) {
        previousTap.current = null;
        setWarning({ warnings, next, focus });
        return;
      }
    }
    const move = moveAfterAction(state, next);
    if (move) {
      previousTap.current = null;
      if (cursor) point({ column: move.actor.column, row: move.actor.row });
      setState(move.state);
      setFocus(null);
      return;
    }
    setState(next);
    setFocus(focus ?? autoRuneChoice(state, next));
  }
  function updateAction(next: ReturnType<typeof actionTap | typeof attackTap>) {
    previousTap.current = next.previousTap;
    propose(next.state, next.focus);
  }
  const focused = state?.units.find(unit => unit.id === focus?.id);
  const inspecting = focus?.kind === "inspect";
  const shown = inspecting ? focused : selected;
  const ice = focus?.kind === "illusion" ? focused : shown && state?.units.find(u => atIllusion(u, shown));
  const marks = state ? channelMarks(state) : [];
  const mark = marks.find(m => m.caster.id === (focus?.kind === "mark" ? focus.id : shown?.id)) ??
    marks.find(m => m.followed === shown?.id) ??
    marks.find(m => shown && m.tiles.some(t => t.column === shown.column && t.row === shown.row));
  const ask = focus?.kind === "area" && state?.units.find(u => u.id === focus.ask);
  const approach = focus?.kind === "approach";
  const sheet = focus?.kind === "skills" || focus?.kind === "items";
  const area = focus?.kind === "area" && selected?.skills.find(skill => skill.id === focus.actionId);
  const cast = state && selected && focus?.kind === "area" && focus.centre
    ? previewArea(state, selected.id, focus.actionId, focus.centre, focus.follow, focus.landing) : null;
  const actionId = focus?.kind === "skill" || focus?.kind === "item" ? focus.actionId : null;
  const element = focus?.kind === "skill" && focus.element;
  const summon = state && element && focus.square ? previewSummon(state, element, focus.square) : null;
  const dispel = state && !element && focus?.kind === "skill" && focus.square
    ? previewDispel(state, focus.actionId, focus.square) : null;
  const rock = state && selected && !summon && !dispel && (focus?.kind === "attack" || focus?.kind === "skill") && focus.square
    ? previewRubble(state, selected, focus.square, selected.skills.find(s => s.id === actionId)) : null;
  const previewAction = focus?.kind === "item" ? previewItem : previewSkill;
  const actionPreview = state && actionId && focused ? previewAction(state, actionId, focused.id) : null;
  const result = !speech.active && state?.outcome ? summarizeBattle(state) : null;
  const dead = questReturn ? state?.units.find(u => u.id === "hero" && u.defeated)
    : state ? keyDeath(state) : undefined;
  const gameOver = !speech.active && !!storyHref && state?.outcome === "defeat" && state.rules.defeat_rule === "downed"
    && state.units.some(u => u.id === "hero" && u.faction === "ally");
  const easyLoss = storyHref && state?.outcome === "defeat" && state.rules.defeat_rule === "easy";
  const resultButtons = result && !gameOver && !easyLoss && (
    <div className="actions">
      {resultActions ? result.ok && resultActions(result.summary, retry) : (
        <button onClick={retry}>
          <Icon name="restart" />{state?.outcome === "defeat" ? "Try again" : "Restart battle"}
        </button>
      )}
    </div>
  );
  const options = state && selected ? attackOptions(state, selected.id) : [];
  const canAttack = !!options.length || !!(state && selected && rubbleTargets(state, selected).length);
  const rune = focus?.kind === "shield" ? focus.rune : undefined;
  const hold = focus?.kind === "shield" && focus.hold;
  const direction = focus?.kind === "shield" ? focus.facing : null;
  const dropping = focus?.kind === "drop";
  const aiming = dropping || !!direction || approach || !!area || !!actionId || focus?.kind === "attack" || focus?.kind === "shortcut";
  const preview = state && selected && focused && aiming && !actionId
    ? previewAttack(state, selected.id, focused.id) : null;

  // Ordinary attacks only expose damage in previewAttack. Resolve once
  // when there are exits, and commit the same result on confirmation.
  const attackResult = state && preview && focused && state.exit_triggers.length
    ? attackUnit(state, focused.id) : undefined;
  const finished = state?.phase === "ally" && !state.outcome && allAlliesFinished(state);
  const event = state?.log.at(state.outcome ? -2 : -1);
  // The end-of-turn prompt otherwise covers the retreat in mid-board.
  // Keep the regular action bar usable throughout.
  const flight = state?.log.slice(start).find(e => e.type === "fled");
  const [shownFlight, setShownFlight] = useState<typeof flight>();
  useEffect(() => {
    if (!flight || !finished || !playback) return;
    let cancelled = false;
    let timer: number | undefined;
    playback.done.then(() => {
      if (!cancelled) timer = window.setTimeout(() => setShownFlight(flight), 1000);
    });
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [flight, finished, playback]);
  const actorId = event?.type === "cast" ? event.casterId : event?.type === "attack" ? event.attackerId
    : event?.type === "aid" || event?.type === "bleed" || event?.type === "wellspring" || event?.type === "tether" || event?.type === "chill_step" || event?.type === "devotion" || event?.type === "summon" || event?.type === "vanish" || event?.type === "dispel" || event?.type === "stealth" || event?.type === "recovery" || event?.type === "recovered"
    || event?.type === "fled" || (event?.type === "heal" && event.healed !== undefined) ? event.unitId : null;
  const actor = state?.units.find(unit => unit.id === actorId);
  function apply(next: BattleState | null) {
    propose(next, null);
  }
  function onDrag(next: BattleState) {
    previousTap.current = null;
    if (next !== state) apply(next);
  }
  // Both inputs consume a playback skip, except taps completing a move gesture.
  function skipPress(tile: Tile, time: number) {
    if (!playback?.skip()) return false;
    if (cursor) point(tile);
    const target = approach || (action?.beforeMove && action.kind !== "area") ? focused : null;
    if (target && target.column === tile.column && target.row === tile.row) return false;
    if (selected?.hasMoved && !aiming && selected.column === tile.column && selected.row === tile.row &&
        isDoubleTap(previousTap.current, { ...tile, time }, DOUBLE_TAP_MS)) return false;
    previousTap.current = null;
    return true;
  }
  function onTile(column: number, row: number, time: number) {
    if (cursor) point({ column, row });
    if (warning || sheet || ask || state?.phase !== "ally" || state.outcome) return;
    if (focus?.kind === "wait") return setFocus(null);
    const tap = { column, row, time };
    if (dropping) {
      const next = dismount(state, tap);
      if (next !== state) apply(next);
      return;
    }
    if (direction && selected) {
      const next = shieldTap(state, selected, direction, previousTap.current, tap, hold, rune);
      previousTap.current = next?.previousTap ?? null;
      if (next) {
        setState(next.state);
        setFocus(next.focus);
      }
      return;
    }
    if (action) return updateAction(actionTap(state, action, tap, previousTap.current));
    const unit = state.units.find(u => onBoard(u) && u.column === column && u.row === row);
    const previous = previousTap.current;
    const double = isDoubleTap(previous, tap, DOUBLE_TAP_MS);
    // A tap that cancels targeting must never start a wait gesture.
    previousTap.current = aiming ? null : tap;
    // The first tap may have opened a shortcut preview of an intercepted shot.
    if (double && !previous?.previewed && !approach && unit?.faction === "enemy" && selected && focus?.kind !== "attack") {
      const destination = attackDestination(state, unit.id);
      if (destination) {
        previousTap.current = null;
        beforeApproach.current = state;
        return propose(moveUnit(state, destination.column, destination.row), { kind: "approach", id: unit.id });
      }
    }
    if (double && !aiming && unit?.faction === "ally") {
      const next = allyDoubleTap(state, unit);
      if (next) {
        previousTap.current = null;
        setState(next.state);
        return setFocus(next.focus);
      }
    }
    const canAim = unit && options.some(option => option.aimed === unit);
    if (canAim && (focus?.kind === "attack" || unit.faction === "enemy")) {
      const kind = approach ? "approach" : focus?.kind === "attack" ? "attack" : "shortcut";
      return updateAction(attackTap(state, kind, preview && focused ? focused.id : null, unit.id, tap, previous));
    }
    if (approach) return;
    if (aiming && unit === selected) return setFocus(null);
    const stone = rubbleAt(state, tap);
    if (stone && !aiming) return setFocus({ kind: "rubble", id: null, stacks: stone.stacks });
    if (stone && selected && focus?.kind === "attack" && previewRubble(state, selected, tap)) {
      const gesture = targetGesture(rock?.rock === stone, tap, previous);
      previousTap.current = gesture.previousTap;
      if (gesture.confirm && rock) return apply(rock.result);
      return setFocus({ kind: "attack", square: {column,row}, id: null });
    }
    if (focus?.kind === "attack") return setFocus({ kind: "attack", id: null });
    if (!unit) {
      if (preview) return setFocus(null);
      const moved = moveUnit(state, column, row);
      const touched = marks.find(m => m.tiles.some(t => t.column === column && t.row === row));
      if (moved !== state) return apply(moved);
      const owner = state.units.find(u => atIllusion(u, tap));
      if (owner) return setFocus({ kind: "illusion", id: owner.id });
      if (touched) return setFocus({ kind: "mark", id: touched.caster.id });
      return apply(deselect(state));
    }
    if (selected && canBoard(state, selected, unit)) {
      const next = moveUnit(state, column, row);
      if (next !== state) return apply(next);
    }
    if (unit === selected && unit.hasMoved) {
      if (inspecting) setFocus(null);
      return;
    }
    const next = selectUnit(state, unit.id);
    if (next !== state) return apply(next);
    setFocus({ kind: "inspect", id: unit.id });
  }

  return (
    <main className={view.diamonds ? "battle diamonds" : "battle"} onClickCapture={event => {
      if ((event.target as Element).closest(".direction-pad, .board-controls")) return;
      if ((event.target as Element).closest("button")) playback?.skip();
    }} onClick={event => {
      if ((event.target as Element).closest(".direction-pad, .board-controls")) return;
      if ((event.target as Element).closest("button")) previousTap.current = null;
      if (!aiming && !sheet && !(event.target as Element).closest(".grid, button")) setFocus(null);
    }}>
      <header>
        <BattleMenu view={view} settings={settings} storyHref={storyHref}
          outcome={state?.outcome} retry={retry} pause={setPaused} />
        <h1>{title}</h1>
        {state && <ReachButton {...settings.reach} />}
        {state && (
          <div className="turn" aria-live="polite">
            Turn {state.turn} - {speech.active && state.turn === 1 && !state.log.length ? "Before the battle" : state.outcome && !speech.active ? "Battle over" : (
              <strong className={state.phase}>{state.phase === "ally" ? "Ally" : "Enemy"} phase</strong>
            )}
          </div>
        )}
      </header>
      <div className="battle-stage">
        {speech.line && <div className={"battle-speech" + (speech.line.text.length > 90 ? " long" : "")}>
          <button className="skip-talk" onClick={speech.skip}>Skip talk</button>
          <DialogueBox storyId={storyId!} line={speech.line} onNext={speech.next} more />
        </div>}
        <div className="grid-frame" inert={speech.active}>
          <BattleGrid sprites={settings.sprites.enabled} diamonds={view.diamonds} cursor={speech.active ? null : cursor} onTurn={view.rotate}
            reach={showReach(settings.reach.enabled, state, aiming && !direction)} state={state} focus={speech.line ? { kind: "speaker", id: speech.line.speaker } : focus} ready={ready}
            motion={settings.motion} skipPress={skipPress} onTile={onTile}
            onDrag={warning || blocked || finished || aiming || sheet || focus?.kind === "wait" ? undefined : onDrag} />
          {cursor && !speech.active && !view.diamonds && <Cursor tile={cursor} />}
          {gameOver && <GameOver returnToCamp={questReturn && result?.ok ? () => questReturn(result.summary) : undefined} unit={dead} storyHref={storyHref} retry={retry} />}
          {finished && !speech.active && (!flight || flight === shownFlight || !playback) && (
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
        {cursor && !speech.active && <DirectionPad turn={view.turn} diamonds={view.diamonds} cursor={cursor} point={point} paused={paused}
          select={time => {
            if (!skipPress(cursor, time)) onTile(cursor.column, cursor.row, time);
          }} />}
        {state && (
          <section inert={speech.active} className={view.diamonds && result ? "turn-panel battle-result" : "turn-panel"}>
            {easyLoss && result?.ok && resultActions ? (
              <section className="panel story-loss" aria-live="polite">
                <strong>Defeat</strong>
                <h2>The fight is lost</h2>
                <ul><li>Turns: {state.turn}</li><li>Everyone recovers after the fight</li></ul>
                <div className="actions">{resultActions(result.summary, retry)}</div>
              </section>
            ) : state.outcome && !speech.active ? (
              <h2 aria-live="polite">
                {state.outcome === "victory" ? "Victory" : "Defeat"}
              </h2>
            ) : warning ? (
              <MoveWarning warnings={warning.warnings} cancel={() => setWarning(null)}
                confirm={() => { setState(warning.next); setFocus(warning.focus); setWarning(null); }} />
            ) : (
              <>
                {selected?.challenged && (inspecting || focus?.kind === "attack" ||
                  (action && selected.skills.some(s => s.id === action.actionId && s.effect.type === "damage"))) &&
                  <div className="own-hit" role="status">Challenged · Attacks must hit {state.units.find(u => u.id === selected.challenged)?.name ?? "Guardian"}</div>}
                {dropping ? <div className="attack-preview">Tap a gold square on your route to leave the horse there.</div>
                  : direction && selected ? <ShieldAim hold={hold} unit={selected} facing={direction} /> : ask && area && focus?.kind === "area" ? (
                  <TargetBox state={state} caster={selected!} focus={focus} skill={area} unit={ask} choose={choice => updateAction(confirmAction(state, choice))}
                    cancel={() => focus.beforeMove ? updateAction(cancelAction(state, focus)) : setFocus({ ...focus, ask: undefined, centre: null })} />
                ) : approach && selected && focused && preview ? (
                  <ApproachBox result={attackResult} rule={state.rules.defeat_rule} user={selected} target={focused} preview={preview}
                    attack={() => apply(attackResult ?? attackUnit(state, focused.id))} back={() => apply(beforeApproach.current)} />
                ) : focus?.kind === "rubble" ? (
                  <div className="attack-preview">Rubble ×{focus.stacks} · blocks movement and straight shots · each weapon hit removes one</div>
                ) : rock ? (
                  <div className="attack-preview">Rubble ×{rock.rock.stacks} → {rock.left || "Cleared"}
                    {rock.hit && <HitRow result={rock.result} preview={rock.hit} own={rock.hit.friendly} rule={state.rules.defeat_rule} />}
                  </div>
                ) : area ? <AreaPanel skill={area} preview={cast}
                    chooseSide={side => {
                      if (focus?.kind === "area") setFocus({ ...focus, follow: side });
                    }} /> : element ? <SummonPreview element={element} preview={summon} /> : dispel ? <DispelPanel preview={dispel} /> : actionId && selected ? (
                  <SkillPanel state={state} user={selected} item={focus?.kind === "item"} actionId={actionId} preview={actionPreview} />
                ) : mark && !aiming && !shown ? (
                  <ChannelInfo mark={mark} state={state} />
                ) : shown?.downed && !aiming ? (
                  <DownPanel unit={shown} state={state} />
                ) : preview && selected && focused ? (
                  <AttackPanel result={attackResult} rule={state.rules.defeat_rule} selected={selected} focused={focused} preview={preview} downed={state.rules.defeat_rule === "downed" || state.rules.defeat_rule === "easy"} />
                ) : (
                  <div className="unit-info" aria-live="polite">
                    {aiming ? (
                      <>Choose a marked target.<br />Red brackets: enemy · Amber dashes: ally</>
                    ) : shown ? (
                      <UnitDetails state={state} unit={shown} phase={state.phase} inspecting={inspecting}
                        ride={inspecting || !shown.canRide || finished ? undefined :
                          canMount(state, shown) ? () => apply(mount(state)) :
                          dropSquares(state, shown).length ? () => shown.hasMoved
                            ? setFocus({ kind: "drop", id: null }) : apply(dismount(state)) : undefined}
                        actions={!inspecting && selected ? remainingActions(state, shown, canAttack) : undefined} />
                    ) : finished ? "All units have acted." : state.phase === "ally" && "Tap an ally to select it or an enemy to inspect."}
                  </div>
                )}
                {dropping ? <div className="actions"><button onClick={() => setFocus(null)}>Cancel</button></div>
                  : approach || ask ? null : aiming ? (
                  <div className="actions">
                    <button className={rock?.hit?.friendly || cast?.friendly || preview?.friendly || actionPreview?.friendly ? "caution" : "primary"} disabled={!rock && !direction && !summon && !dispel && !cast && !preview && !actionPreview}
                      onClick={() => action ? updateAction(confirmAction(state, action))
                        : apply(rock ? rock.result : direction ? raiseShield(chooseRune(state, rune), direction, state.selectedUnitId, hold) : attackResult ?? attackUnit(state, focused!.id))}>
                      <Icon name="confirm" />Confirm
                    </button>
                    <button onClick={() => action ? updateAction(cancelAction(state, action)) : setFocus(null)}>
                      <Icon name="cancel" />Cancel
                    </button>
                  </div>
                ) : (
                  <BattleActions state={state} selected={selected} sheet={sheet || focus?.kind === "wait"}
                    canAttack={canAttack} setFocus={setFocus} apply={apply} requestEnd={() => {
                      if (blocked) return;
                      const count = unfinishedCount(state);
                      if (count) setEndCount(count);
                      else apply(endPhase(state));
                    }} />
                )}
                {ice?.illusion && !aiming && <div className="attack-preview ice-note">
                  Ice Illusion · Chills enemies that step here · Ends at {ice.name}'s next turn
                </div>}
                {mark && !aiming && shown && <ChannelInfo mark={mark} state={state} />}
              </>
            )}
            {view.diamonds && resultButtons}
          </section>
        )}
        {endCount > 0 && state && <EndTurnQuestion count={endCount} stay={() => setEndCount(0)}
          end={() => { setEndCount(0); apply(endPhase(state)); }} />}
        {focus?.kind === "wait" && selected && state && (
          <ShieldChoice unit={selected} wait={choice => apply(waitUnit(chooseRune(state, choice)))} cancel={() => setFocus(null)}
            aim={(hold, rune) => setFocus({ kind: "shield", hold, rune, id: selected.id, facing: selected.facing })} />
        )}
        {sheet && state && selected && (
          <ActionSheet apply={apply} user={selected} state={state} items={focus.kind === "items"} setFocus={setFocus} />
        )}
      </div>
      {state && !speech.active && (
        <section className="turn-panel">
          {cast && !ask && <AreaHits preview={cast} />}
          <section className="panel event" style={flight ? { padding: "4px 7px", fontSize: 13, lineHeight: 1.25 } : undefined}
            aria-label="Latest event" aria-live="polite">
            {actor && !flight && <Badge unit={actor} />}
            <div><h3 style={flight ? { display: "inline", marginRight: 6 } : undefined}>Latest</h3>{state === initialState && state.phase === "enemy"
              ? "The enemy is faster and moves first." : latestEvent(state, start) ?? "—"}</div>
          </section>
          {!state.outcome && (
            <section className="panel goals" aria-label="Goals">
              <h3>Goals</h3>
              <div><Icon name="flag" />Win: {goals(state, "win")}</div>
              <div><Icon name="loss" />Lose: {goals(state, "lose", false, !!questReturn) || "all allies are out"}</div>
            </section>
          )}
          {!view.diamonds && resultButtons}
          {result && description && <section className="panel goals">
            <h3>{title}</h3>{description}
            <div>Win: {goals(state, "win")}</div>
            <div>Lose: {goals(state, "lose", false, !!questReturn) || "all allies are out"}</div>
          </section>}
          {result && <BattleSummary state={state} result={result} />}
        </section>
      )}
      <div className="status" role="status">
        {messages.map((message, index) => <div key={index}>{message}</div>)}
      </div>
    </main>
  );
}
