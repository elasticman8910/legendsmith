import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { castArea } from "../src/engine/core/area";
import { previewSkill, useSkill } from "../src/engine/core/skills";
import { attackUnit, distance } from "../src/engine/core/combat";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { beginChannel, channelMarks } from "../src/engine/core/channel";
import { silence } from "../src/engine/core/status";
import { attackDestination } from "../src/engine/core/boardReach";
import { summarizeBattle } from "../src/translate/battleSummary";
import { latestEvent } from "../components/latestEvent";

const setup = () => structuredClone(prepareBattle("the-ember-circle")!.initialState!);
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const foe = "bandit_sorcerer";
function nextTurn(s: BattleState) {
  let turn = endPhase(s);
  for (let i = 0; i <= s.units.length * 2; i++) {
    const next = nextEnemyAction(turn);
    if (next === turn) return endPhase(next);
    turn = next;
  }
  throw new Error("Enemy phase did not finish");
}

test("Ember Circle is lost on idle turn 9 and the result still summarizes", () => {
  let s = setup();
  while (!s.outcome && s.turn < 12) s = nextTurn(s);
  expect(s).toMatchObject({ turn: 9, outcome: "defeat" });
  expect(summarizeBattle(s).ok).toBe(true);
});

test("sorcerer follows Archer deterministically. Silence breaks it and expires after the enemy phase", () => {
  const before = nextTurn(setup());
  const copy = structuredClone(before);
  const s = nextTurn(before);
  expect(s).toEqual(nextTurn(before));
  expect(before).toEqual(copy);
  expect(channelMarks(s)[0].followed).toBe("archer");
  const ready = selectUnit(s,"archer");
  const preview = previewSkill(ready,"silencing_shot",foe)!;
  const result = preview.result;
  expect(preview.damage).toBe(3);
  expect(result.log.slice(-2).map(e => e.type)).toEqual(["interrupted","silenced"]);
  expect(latestEvent(result)).toBe("Archer silences Bandit Sorcerer and breaks Firestorm");
  expect(unit(result,foe).cooldowns.firestorm).toBe(3);
  expect(unit(result,"archer").cooldowns.silencing_shot).toBe(3);
  const enemy = endPhase(result);
  expect(unit(enemy,foe).cooldowns.firestorm).toBe(2);
  expect(unit(enemy,foe).silencedUntil).toBe(3);
  expect(beginChannel(enemy,foe,"firestorm",{ kind:"unit",unitId:"hero" })).toBe(enemy);
  expect(unit(endPhase(enemy),foe).silencedUntil).toBeUndefined();
});

function alone(id: string) {
  const s = setup();
  s.units = s.units.filter(u => u.faction === "ally" || u.id === id);
  return s;
}

test("sorcerer picks an area spanning separated units and skips a lone target or silence", () => {
  const s = alone(foe);
  s.units = s.units.filter(u => !["knight","archer"].includes(u.id));
  Object.assign(unit(s,foe),{column:4,row:6});
  const enemy = endPhase(s);
  const next = nextEnemyAction(enemy);
  expect(channelMarks(next)[0]).toMatchObject({ followed:null, centre:{column:4,row:9} });
  expect(channelMarks(nextEnemyAction(silence(enemy,"hero",foe)))).toEqual([]);
  unit(s,"mage").column = 9;
  expect(channelMarks(nextEnemyAction(endPhase(s)))).toEqual([]);
});

test.each([false,true])("steps clear of area or followed teammate (follow=%s)", follow => {
  const s = setup();
  const centre = {column:6,row:5};
  Object.assign(unit(s,"grunt_2"),centre);
  Object.assign(unit(s,"grunt_1"),{column:5,row:5});
  const active = beginChannel(selectUnit(s,"mage"),"mage","firestorm",
    follow ? {kind:"unit",unitId:"grunt_2"} : {kind:"area",centre});
  const after = nextEnemyAction(endPhase(active));
  expect(distance(unit(after,"grunt_1"), centre)).toBeGreaterThan(2);
  if (follow) {
    const moved = nextEnemyAction(after);
    expect(unit(moved,"grunt_2").row).toBeGreaterThan(5);
    expect(channelMarks(moved)[0].centre.row).toBe(unit(moved,"grunt_2").row);
  }
});

function archerTurn() {
  const s = alone("shooter");
  Object.assign(unit(s,"shooter"),{column:6,row:3});
  const active = castArea(selectUnit(s,"mage"),"mage","firestorm",{column:2,row:9});
  return endPhase(active);
}

test("Bandit Archer moves to silence, never silences a non-caster, and prefers a lethal ordinary hit", () => {
  const s = archerTurn();
  const next = nextEnemyAction(s);
  expect(next.log[1]).toMatchObject({skill:"Silencing Shot",targetId:"mage"});
  expect(unit(next,"shooter").hasMoved).toBe(true);
  const ally = endPhase(next);
  expect(unit(ally,"mage").silencedUntil).toBe(2);
  expect(unit(ally,"mage").cooldowns.firestorm).toBe(2);
  expect(unit(endPhase(ally),"mage").silencedUntil).toBeUndefined();
  unit(s,"archer").hp = 1;
  expect(nextEnemyAction(s).log[1]).toMatchObject({ type:"attack",targetId:"archer",downCount:2 });
  const normal = alone("shooter");
  Object.assign(unit(normal,"shooter"),{column:6,row:3});
  expect(nextEnemyAction(endPhase(normal)).log[0]).not.toHaveProperty("skill");
});

test("a silenced ranged enemy prioritizes a channeling target with an ordinary attack", () => {
  const s = silence(archerTurn(),"archer","shooter");
  unit(s,"archer").stats.defense = 0;
  const event = nextEnemyAction(s).log.at(-1);
  expect(event).toMatchObject({type:"attack",targetId:"mage",damage:8});
  expect(event).not.toHaveProperty("skill");
});

test("approach returns to the same tile, selection and move with no attack", () => {
  const s = selectUnit(nextTurn(setup()),"archer");
  const destination = attackDestination(s,"shooter")!;
  const moved = moveUnit(s,destination.column,destination.row);
  expect(unit(moved,"archer").hasMoved).toBe(true);
  expect(moved.log).toEqual(s.log);
  expect(undoMove(moved)).toEqual(s);
});

test("Flame Cross, an interruption and focused attacks win on turn six", () => {
  let s = nextTurn(setup());
  function act(id: string, tile?: [number, number], target?: string, skill?: string) {
    s = selectUnit(s, id);
    expect(s.selectedUnitId).toBe(id);
    if (tile) {
      const moved = moveUnit(s, ...tile);
      expect(moved).not.toBe(s);
      s = moved;
    }
    if (target) {
      const hit = skill ? useSkill(s, skill, target) : attackUnit(s, target);
      expect(hit).not.toBe(s);
      s = hit;
    }
    s = waitUnit(s);
  }
  s = castArea(moveUnit(selectUnit(s,"mage"),6,6),"mage","flame_cross",{column:6,row:2});
  act("archer",[5,6],"shooter","aimed_shot");
  act("hero",[4,6]);
  act("knight",[5,7]);
  s = nextTurn(s);
  act("archer",[3,4],foe,"silencing_shot");
  expect(latestEvent(s)).toContain("breaks Firestorm");
  act("hero",[4,5],"grunt_1");
  act("knight",[5,6],"grunt_1");
  act("mage",[6,9]);
  s = nextTurn(s);
  act("archer",[3,3],foe);
  act("hero",undefined,"grunt_2");
  act("knight",[5,4],"grunt_2");
  s = nextTurn(s);
  act("archer",undefined,foe);
  act("hero",undefined,"grunt_1");
  act("knight",undefined,"grunt_1");
  s = nextTurn(s);
  act("hero",undefined,"grunt_3");
  act("knight",[5,6],"grunt_3");
  act("archer",undefined,"shooter","aimed_shot");
  expect(s).toMatchObject({turn:6,outcome:"victory"});
  expect(summarizeBattle(s).ok).toBe(true);
});

test("an archer chooses the more dangerous channel first, then board order", () => {
  const s = alone("shooter");
  Object.assign(unit(s,"shooter"), {column:5,row:5});
  unit(s,"hero").skills = unit(s,"mage").skills;
  const first = castArea(selectUnit(s,"hero"), "hero", "firestorm", {column:0,row:9});
  const second = castArea(selectUnit(waitUnit(first),"mage"), "mage", "firestorm", {column:6,row:5});
  const enemy = endPhase(second);
  expect(nextEnemyAction(enemy).log.at(-1)).toMatchObject({type:"silenced",unitId:"mage"});
  const tied = castArea(selectUnit(waitUnit(first),"mage"), "mage", "firestorm", {column:9,row:9});
  expect(nextEnemyAction(endPhase(tied)).log.at(-1)).toMatchObject({type:"silenced",unitId:"hero"});
});
