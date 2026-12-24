import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { badge } from "../src/engine/scene/channelArt";
import AreaPanel from "../components/AreaPanel";
import { remainingActions } from "../components/BattleActions";
import { ChannelInfo } from "../components/ChannelPanels";
import { latestEvent } from "../components/latestEvent";
import { UnitDetails } from "../components/UnitDetails";
import { endPhase, selectUnit, waitUnitById, type BattleState } from "../src/engine/core/battleState";
import { beginChannel, channelMarks, finishUnitTurn } from "../src/engine/core/channel";
import { previewArea } from "../src/engine/core/area";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnit, moveUnitById, undoMove } from "../src/engine/core/movement";
import { drawAreaAim } from "../src/engine/scene/areaArt";
import { squareToScreen } from "../src/engine/scene/projection";
import { showHolds } from "../src/engine/scene/tileArt";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const team = defaultTicks(base);
const spell = "archmage_firestorm";
const at = (column: number, row: number) => ({ column, row });
const ground = { kind: "area", centre: at(4, 5) } as const;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const round = (s: BattleState) => endPhase(endPhase(s));
const count = (s: BattleState) => channelMarks(s)[0]?.turns;
const info = (s: BattleState) => renderToStaticMarkup(<ChannelInfo state={s} mark={channelMarks(s)[0]} />)
  .replaceAll("&#x27;", "'");

function setup(side: BattleState["phase"], opponents: number) {
  const s = fieldLineup(base, 4, team, 10, {}, team);
  const allies = s.units.filter(u => u.faction === side);
  const others = s.units.filter(u => u.faction !== side).slice(0, opponents);
  const mage = unit(s, side === "ally" ? "mage" : "enemy_mage");
  s.units = [...allies.filter(u => u !== mage), mage, ...others];
  s.units.forEach((u, i) => Object.assign(u, at(i, 9), { exactSpeed: 10 }));
  Object.assign(mage, at(4, 7));
  Object.assign(others[0], at(4, 4));
  s.phase = side;
  if (side === "ally") s.selectedUnitId = mage.id;
  return s;
}

function start(side: BattleState["phase"], opponents: number) {
  return beginChannel(setup(side, opponents), side === "ally" ? "mage" : "enemy_mage", spell, ground);
}

test("no count on the casting side until its next phase, even for the caster's own Wait", () => {
  const cast = start("ally", 2);
  const waited = waitUnitById(cast, "mage");
  expect(count(waited)).toBe(4);
  expect(count(waitUnitById(waited, "guard"))).toBe(4);
  expect(count(endPhase(waited))).toBe(4);
  expect(count(round(waited))).toBe(2);
  expect(channelMarks(undoMove(cast))).toEqual([]);
});

test("four opposing finishes still release before the caster’s phase", () => {
  const enemy = endPhase(start("ally", 4));
  const returned = endPhase(enemy);
  expect(returned.log.at(-1)).toMatchObject({ type: "cast", released: true, turn: enemy.turn });
  expect(unit(returned, "mage")).toMatchObject({ hasAttacked: false, hasActed: false });
});

test("End turn skips downed opponents and never double counts a completed turn", () => {
  const cast = start("enemy", 4);
  Object.assign(unit(cast, "fighter"), { hp: 0, downed: true });
  const waited = waitUnitById(endPhase(cast), "guard");
  expect(count(waited)).toBe(3);
  expect(count(endPhase(waited))).toBe(1);
});

test("a new cast can finish a teammate's count and immediately lose the new channel", () => {
  const s = round(start("ally", 3));
  expect(count(s)).toBe(1);
  const other = unit(s, "guard");
  Object.assign(other, at(3, 5), { hp: 1, hasMoved: true, skills: unit(s, "mage").skills });
  const preview = previewArea(selectUnit(s, other.id), other.id, spell, ground.centre)!;
  expect(unit(preview.result, other.id).downed).toBe(true);
  expect(channelMarks(preview.result)).toEqual([]);
  expect(renderToStaticMarkup(<AreaPanel preview={preview} skill={preview.skill} />)).not.toContain("Lands after");
});

test("own Wait counts and releases at zero, and either Wait can be undone", () => {
  const pending = round(start("ally", 2));
  const counted = waitUnitById(pending, "guard");
  expect(count(counted)).toBe(1);
  expect(undoMove(counted)).toEqual(selectUnit(pending, "guard"));
  const landed = waitUnitById(counted, "scout");
  expect(channelMarks(landed)).toEqual([]);
  expect(landed.log.at(-1)).toMatchObject({ type: "cast", centre: ground.centre, released: true });
  expect(unit(landed, "mage").hasActed).toBe(false);
  expect(undoMove(landed)).toEqual({
    ...selectUnit(counted, "scout"), undoableUnitId: null, beforeWaitTick: undefined,
  });
});

test("the caster can finish first, spending its action with three left, or undo that release", () => {
  const pending = round(start("ally", 1));
  expect(count(pending)).toBe(3);
  const result = waitUnitById(pending, "mage");
  expect(unit(result, "mage")).toMatchObject({ hasActed: true, hasAttacked: true, cooldowns: { [spell]: 1 } });
  expect(unit(result, "guard").hasActed).toBe(false);
  expect(latestEvent(result)).toBe("Firestorm goes off: 2 hit");
  expect(undoMove(result)).toEqual(selectUnit(pending, "mage"));
});

test("a caster move releases at its new position, and Undo restores position, mark and HP", () => {
  const ready = selectUnit(round(start("ally", 1)), "mage");
  const moved = moveUnit(ready, 5, 7);
  expect(unit(moved, "mage")).toMatchObject({ hasMoved: true, hasActed: true });
  expect(moved.log.at(-1)).toMatchObject({ type: "cast", centre: ground.centre, hits: [{ targetId: "enemy_fighter" }] });
  expect(undoMove(moved)).toEqual(ready);
});

test("End turn finishes pending casters in board-list order, even opposite to cast order", () => {
  const s = setup("ally", 1);
  const mage = unit(s, "mage");
  s.units = [{ ...mage, id: "first", ...at(7, 7) }, mage, unit(s, "enemy_fighter")];
  const cast = waitUnitById(beginChannel(s, mage.id, spell, ground), mage.id);
  const two = beginChannel(selectUnit(cast, "first"), "first", spell, { kind: "area", centre: at(8, 5) });
  const ready = round(two);
  expect(channelMarks(ready).map(m => m.turns)).toEqual([3, 3]);
  const ended = endPhase(ready);
  expect(ended.log.filter(e => e.type === "cast").map(e => e.casterId)).toEqual(["first", "mage"]);
  expect(channelMarks(ended)).toEqual([]);
});

test("an enemy caster moves and releases first, even with count left", () => {
  const s = setup("enemy", 1);
  s.units = [unit(s, "enemy_mage"), unit(s, "enemy_guard"), unit(s, "fighter")];
  Object.assign(unit(s, "fighter"), at(4, 1));
  const ready = round(beginChannel(s, "enemy_mage", spell, ground));
  expect(count(ready)).toBe(3);
  const result = nextEnemyAction(ready);
  expect(result.log.at(-1)).toMatchObject({ type: "cast", released: true, casterId: "enemy_mage" });
  expect(unit(result, "enemy_mage")).toMatchObject({ hasMoved: true, hasActed: true });
  expect(unit(result, "enemy_guard").hasActed).toBe(false);
});

test("enemy teammates can complete the countdown before the caster gets to act", () => {
  const ready = round(start("enemy", 2));
  expect(count(ready)).toBe(2);
  const first = nextEnemyAction(ready);
  expect(count(first)).toBe(1);
  const next = nextEnemyAction(first);
  expect(next.log.at(-1)).toMatchObject({ type: "cast", released: true });
  expect(unit(next, "enemy_mage").hasActed).toBe(false);
});

test.each([true, false])("follow the moved unit and check maximum range on release (limited %s)", limited => {
  const s = setup("ally", 1);
  const mage = unit(s, "mage");
  if (limited) mage.skills = mage.skills.map(skill => skill.id === spell ? { ...skill, max_range: 3 } : skill);
  const cast = beginChannel(s, "mage", spell, { kind: "unit", unitId: "enemy_fighter" });
  const other = moveUnitById(endPhase(cast), "enemy_fighter", at(5, 4));
  const result = waitUnitById(endPhase(other), "mage");
  expect(channelMarks(result)).toEqual([]);
  expect(result.log.at(-1)).toMatchObject(limited ? { type: "fizzled" } :
    { type: "cast", centre: at(5, 4), hits: [{ targetId: "enemy_fighter" }] });
});

test("countdown information distinguishes both sides, a short phase and the caster's deadline", () => {
  expect(info(start("ally", 4))).toContain("Lands after 4 enemy turns.");
  expect(info(start("ally", 2))).toContain("Lands after 4 turns: 2 enemy, then your own. At the latest when Archmage ends its next turn.");
  expect(info(round(start("ally", 2)))).toContain("Lands after 2 more of your units' turns, or when Archmage ends its turn.");
  expect(info(endPhase(start("enemy", 4)))).toContain("Your units have 4 turns before impact.");
  const incoming = endPhase(start("enemy", 2));
  expect(info(incoming)).toContain("Your 2 turns will not finish it. It lands in the enemy's turn, at the latest when Enemy Archmage acts.");
  expect(info(waitUnitById(incoming, "guard"))).toContain("Your 1 turn will not finish it.");
});

test("only selecting the releasing caster shows the warning and HP rows, including accurate self damage", () => {
  const pending = round(start("ally", 2));
  expect(info(pending)).not.toContain("hit-row");
  const s = selectUnit(pending, "mage");
  const mage = unit(s, "mage");
  const card = renderToStaticMarkup(<UnitDetails unit={mage} inspecting={false} actions={remainingActions(s, mage, false)} />);
  expect(card).toContain("Ending this unit&#x27;s turn casts Firestorm now");
  const box = info(s);
  expect(box).toContain("Your units will be hit");
  expect(box).toContain("Archmage (yours)");
  expect(box.match(/damage-bar/g)).toHaveLength(2);
  const landed = waitUnitById(s, "mage");
  for (const id of ["mage", "enemy_fighter"]) {
    const before = unit(s, id).hp, after = unit(landed, id).hp;
    expect(box).toContain(before + " → " + after + "<strong>−" + (before - after));
  }
});

test("a held landing choice keeps a separate teal outline inside the red stance border", () => {
  const s = fieldLineup(base, 4, team, 10, { unit_fighter: ["attack", "magic"] }, ["unit_fighter:battlemage"]);
  const [user,,,, target, holder] = s.units;
  Object.assign(user, at(2, 6));
  Object.assign(target, at(6, 6));
  Object.assign(holder, at(7, 5), { facing: "down", shield: { holding: true, fraction: 0.5, priorFacing: "down" } });
  const skill = user.skills.find(k => k.id === "spellstrike")!;
  const edges: [string, number][] = [];
  const held = squareToScreen(at(7, 6));
  let onChoice = false;
  const ctx = {
    save() {}, restore() {}, fillRect() {}, setLineDash() {}, fill() {},
    translate(x: number, y: number) { onChoice = x === held.x && y === held.y; },
    strokeRect(inset: number) {
      if (onChoice) edges.push([ctx.strokeStyle as string, inset]);
    },
  } as unknown as CanvasRenderingContext2D;
  vi.stubGlobal("Path2D", class {});
  try {
    drawAreaAim(ctx, s, user, skill, { kind: "area", centre: target, actionId: skill.id, id: null });
    showHolds(ctx, s);
    const inner = edges.find(([color]) => color === "#70e4d0");
    const outer = edges.find(([color]) => color === "#ff886e");
    expect(inner![1]).toBeGreaterThan(outer![1]);
  } finally {
    vi.unstubAllGlobals();
  }
});

function badgeNumber(s: BattleState, id: string) {
  const ctx = { translate: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn(), fillText: vi.fn() };
  badge(ctx as unknown as CanvasRenderingContext2D, unit(s, id));
  return ctx.fillText.mock.calls[0]?.[0];
}

test.each(["ally", "enemy"] as const)("%s caster badge follows each completion and vanishes on impact", side => {
  const s = start(side, 4);
  const id = side === "ally" ? "mage" : "enemy_mage";
  expect(badgeNumber(s, id)).toBe("4");
  let phase = endPhase(s);
  const opponents = phase.units.filter(u => u.faction !== side);
  for (const [index, opponent] of opponents.entries()) {
    phase = finishUnitTurn(phase, opponent.id);
    expect(badgeNumber(phase, id)).toBe(index === 3 ? undefined : String(3 - index));
  }
});

test("the whole-turn Ember Circle channel uses the same badge and clears on release", () => {
  const s = prepareBattle("the-ember-circle")!.initialState!;
  const mage = unit(s, "mage");
  s.selectedUnitId = mage.id;
  const cast = beginChannel(s, mage.id, "firestorm", { kind: "area", centre: at(mage.column,mage.row - 2) });
  expect(badgeNumber(cast, mage.id)).toBe("1");
  expect(badgeNumber(round(cast), mage.id)).toBeUndefined();
});
