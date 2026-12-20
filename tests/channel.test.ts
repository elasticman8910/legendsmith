import { test, expect } from "vitest";
import { beginChannel, channelMarks, type ChannelTarget } from "../src/engine/core/channel";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { attackUnit, previewAttack, skillImpact } from "../src/engine/core/combat";
import { previewArea } from "../src/engine/core/area";
import { previewSkill, useSkill, useItem, skillStatus } from "../src/engine/core/skills";
import { silence } from "../src/engine/core/status";
import { undoMove, moveUnit } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsSchema, skillsById } from "../src/translate/skillRegistry";
import { actionTap } from "../components/actionTap";
import { latestEvent } from "../components/latestEvent";
import { channelText, silenceText } from "../src/translate/battleWords";

const fire = skillsById.get("firestorm")!;
const shot = skillsById.get("silencing_shot")!;
const centre = { column: 6, row: 5 };
const area: ChannelTarget = { kind: "area", centre };
const follow = (unitId: string): ChannelTarget => ({ kind: "unit", unitId });
const setup = () => structuredClone(prepareBattle("the-ember-circle")!.initialState!);
const round = (s: BattleState) => endPhase(endPhase(s));
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
function start(s = setup(), target = area) {
  return beginChannel(selectUnit(s, "mage"), "mage", fire.id, target);
}

test("skill registry allows a negative bonus and optional leash but rejects malformed combinations", () => {
  const valid = (skill: unknown) => skillsSchema.safeParse({ schema_version: "1.8", skills: [skill] }).success;
  expect(valid(shot)).toBe(true);
  expect(valid({ ...fire, max_range: 3 })).toBe(true);
  for (const bad of [{ ...shot, max_range: 2 }, { ...fire, area: undefined }, { ...fire, silence: true },
    { ...fire, max_range: -1 }, { ...fire, channel: { turns: 1.2 } }, { ...fire, channel: { turns: 0 } },
    { ...shot, effect: { type: "heal", amount: 2 } }]) expect(valid(bad)).toBe(false);
});

test("area stays fixed, releases once before the next ally acts, even if empty", () => {
  const s = setup();
  Object.assign(unit(s, "grunt_1"), centre);
  const copy = structuredClone(s);
  const enemy = endPhase(start(s));
  expect(enemy.log.map(e => e.type)).toEqual(["channel_began"]);
  const moved = { ...enemy, units: enemy.units.map(u => u.id === "grunt_1" ? { ...u, row: 1 } : u) };
  const next = endPhase(moved);
  expect(next.log.at(-1)).toMatchObject({ type: "cast", released: true, centre, hits: [] });
  expect(latestEvent(next)).toBe("Firestorm goes off: Hits no one");
  expect(round(next).log).toEqual(next.log);
  expect(s).toEqual(copy);
});

test("two turns restrict actions but allow movement and Wait, then release", () => {
  const s = setup();
  const mage = unit(s, "mage");
  mage.hp = 12;
  mage.skills = [{ ...fire, channel: { turns: 2 } }, ...mage.skills.slice(0, 2)];
  const next = selectUnit(round(start(s)), "mage");
  expect(channelMarks(next)[0].turns).toBe(1);
  expect(attackUnit(next, "archer")).toBe(next);
  expect(previewArea(next, "mage", "flame_cross", centre)).toBeNull();
  expect(beginChannel(next, "mage", fire.id, area)).toBe(next);
  expect(useItem(next, "healing_draught", "mage")).toBe(next);
  expect(waitUnit(next).selectedUnitId).toBeNull();
  expect(unit(moveUnit(next, 7, 9), "mage").column).toBe(7);
  expect(undoMove(next)).toBe(next);
  expect(round(next).log.at(-1)).toMatchObject({ type: "cast", turn: 3 });
});

test("an ally can be followed and the caster can move with its own mark", () => {
  const s = start(setup(), follow("archer"));
  const moved = moveUnit(selectUnit(waitUnit(s), "archer"), 5, 6);
  expect(channelMarks(moved)[0].centre).toEqual({ column: 5, row: 6 });
  expect(unit(round(moved), "archer").hp).toBe(13);
  const self = moveUnit(start(setup(), follow("mage")), 8, 9);
  expect(unit(round(self), "mage")).toMatchObject({ hp: 11, column: 8 });
});

test.each(["downed","defeated"])("release stays at the %s target's fall", status => {
  const s = start(setup(), follow("archer"));
  Object.assign(unit(s,"archer"), { [status]: true, hp: 0, row: 8, downCount: 2 });
  const next = round(s);
  expect(next.log.at(-1)).toMatchObject({ centre: { column: 5, row: 8 } });
  expect(unit(next, "knight").hp).toBe(28);
  expect(unit(next, "archer").hp).toBe(0);
});

test("a unit leaving max_range fizzles, an area does not", () => {
  const s = setup();
  unit(s,"mage").skills = [{ ...fire, max_range: 1 }];
  const lost = round(moveUnit(start(s, follow("archer")), 8, 9));
  expect(latestEvent(lost)).toBe("Firestorm fizzles");
  expect(channelMarks(lost)).toEqual([]);
  expect(round(start(s)).log.at(-1)?.type).toBe("cast");
});

test("undo removes move then spell, restores action and cooldown, never crosses a phase", () => {
  const s = start();
  expect(unit(s, "mage").cooldowns.firestorm).toBe(2);
  const back = undoMove(moveUnit(s, 7, 9));
  expect(back).toEqual(s);
  expect(undoMove(back)).toEqual(selectUnit(setup(), "mage"));
  const enemy = endPhase(s);
  expect(undoMove(enemy)).toBe(enemy);
  const moved = moveUnit(selectUnit(setup(), "mage"), 6, 8);
  expect(undoMove(beginChannel(moved, "mage", fire.id, area))).toEqual(moved);
});

test("50% vulnerability applies once after attack, fixed, area and reduced damage, rounding up", () => {
  const s = endPhase(start());
  const mage = unit(s, "mage");
  const shooter = unit(s, "shooter");
  Object.assign(shooter, { column: 6, row: 7 });
  expect(previewAttack(s, "shooter", "mage")?.damage).toBe(8);
  expect(skillImpact(shooter, mage, { type: "damage", amount: 5 }).damage).toBe(8);
  expect(skillImpact(shooter, mage, { type: "damage", bonus: -3 }).damage).toBe(3);
  Object.assign(unit(s, "bandit_sorcerer"), { row: 6, skills: [skillsById.get("flame_cross")] });
  expect(previewArea(s,"bandit_sorcerer","flame_cross",mage)?.hits.find(h => h.hit === mage)?.damage).toBe(5);
});

test("down and revival cannot restore a channel or silence", () => {
  for (const initial of [start(), silence(setup(), "shooter","mage")]) {
    unit(initial,"mage").hp = 1;
    const fallen = attackUnit(selectUnit(waitUnit(initial), "archer"), "mage");
    expect(unit(fallen, "mage").downed).toBe(true);
    expect(fallen.log.at(-1)?.type).toBe(initial.log[0].type === "silenced" ? "silence_ended" : "channel_lost");
    const revived = useSkill(selectUnit(round(fallen),"archer"), "field_dressing", "mage");
    expect(unit(revived, "mage").hp).toBe(4);
    expect(unit(revived, "mage").channel).toBeUndefined();
    expect(unit(revived, "mage").silencePhases).toBeUndefined();
  }
});

test("shot can only aim at enemies, silences the interceptor and respects friendly fire", () => {
  const s = selectUnit(setup(), "archer");
  Object.assign(unit(s,"grunt_1"), { column: 5, row: 5 });
  Object.assign(unit(s,"knight"), { column: 5, row: 6 });
  expect(previewSkill(s, shot.id, "knight")).toBeNull();
  const preview = previewSkill(s, shot.id, "grunt_1")!;
  expect(preview.damage).toBe(1);
  expect(unit(preview.result,"knight").silencePhases).toBe(2);
  expect(unit(preview.result,"grunt_1").silencePhases).toBeUndefined();
  expect(undoMove(preview.result)).toBe(preview.result);
  const blocked = { ...s, rules: { ...s.rules, friendly_fire: false } };
  expect(previewSkill(blocked,shot.id,"grunt_1")).toBeNull();
  const open = { ...blocked, rules: { ...blocked.rules, line_of_sight: false } };
  expect(previewSkill(open,shot.id,"grunt_1")?.hit.id).toBe("grunt_1");
});

test("silence lasts through next own phase, permits non-skills and never refreshes", () => {
  const s = setup();
  unit(s,"mage").hp = 8;
  const blocked = selectUnit(endPhase(silence(endPhase(s),"shooter","mage")), "mage");
  expect(silence(blocked,"shooter","mage")).toBe(blocked);
  expect(skillStatus(blocked,unit(blocked,"mage"),fire)).toBe("Silenced");
  expect(beginChannel(blocked,"mage",fire.id,area)).toBe(blocked);
  expect(previewArea(blocked,"mage","flame_cross",centre)).toBeNull();
  expect(useItem(blocked,"healing_draught","mage")).not.toBe(blocked);
  expect(moveUnit(blocked,7,9)).not.toBe(blocked);
  expect(attackUnit(blocked,"archer")).not.toBe(blocked);
  expect(waitUnit(blocked)).not.toBe(blocked);
  expect(endPhase(blocked).log.at(-1)?.type).toBe("silence_ended");
});

test("channel double tap after preview starts a ground spell or asks about an occupied tile", () => {
  const s = selectUnit(setup(),"mage");
  const focus = { kind:"area" as const, id:null, actionId:fire.id, centre };
  const first = actionTap(s, focus, { ...centre, time: 500 });
  expect(first.state).toBe(s);
  expect(actionTap(s,focus,{ ...centre, time: 600 }, first.previousTap).state.log[0].type).toBe("channel_began");
  const near = { column:6, row:8 };
  expect(actionTap(s,{ ...focus, centre:near },near).state).toBe(s);
  const who = unit(s,"knight");
  const single = actionTap(s, { ...focus, centre:who }, { ...who, time: 500 });
  expect(single.state).toBe(s);
  const ask = actionTap(s, single.focus!, { ...who, time: 600 }, single.previousTap);
  expect(ask.focus).toMatchObject({ ask:"knight" });
  expect(ask.state).toBe(s);
  expect(previewArea(s,"mage",fire.id,who,"knight")?.friendly).toBe(true);
});

test("player grammar includes the caster, followed unit, silencer and recipient", () => {
  expect(channelText("You","Firestorm")).toBe("You begin channeling Firestorm");
  expect(channelText("Mage","Firestorm","You")).toBe("Mage begins channeling Firestorm on you");
  expect(silenceText("You","Mage","Firestorm")).toBe("You silence Mage and break Firestorm");
  expect(silenceText("Archer","You")).toBe("Archer silences you");
});

test("Undo last restores a wait first, then refunds the channel", () => {
  const s = start();
  expect(undoMove(waitUnit(s))).toEqual(s);
  expect(undoMove(undoMove(waitUnit(s)))).toEqual(selectUnit(setup(),"mage"));
});

test("same-phase releases follow start order even when roster order is reversed", () => {
  const s = setup();
  unit(s,"hero").skills = [fire];
  const first = start(s);
  const second = beginChannel(selectUnit(waitUnit(first),"hero"), "hero",fire.id,
    {kind:"area",centre:{column:3,row:5}});
  const next = round(second);
  expect(next.log.filter(e => e.type === "cast").map(e => e.casterId)).toEqual(["mage","hero"]);
  expect(channelMarks(next)).toEqual([]);
});

test("a released area hits every current occupant and respects friendly fire", () => {
  const s = setup();
  Object.assign(unit(s,"grunt_1"), centre);
  Object.assign(unit(s,"hero"), {column:5,row:5});
  const result = round(start(s));
  expect(unit(result,"grunt_1").hp).toBe(9);
  expect(unit(result,"hero").hp).toBe(23);
  expect(latestEvent(result)).toBe("Firestorm goes off: 2 hit");
  const safe = round(start({ ...s, rules:{ ...s.rules, friendly_fire:false } }));
  expect(unit(safe,"hero").hp).toBe(30);
});
