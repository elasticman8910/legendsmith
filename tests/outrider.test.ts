import { expect, test, vi } from "vitest";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { eligiblePromotions, qualifies, selectedPromotion, weaponsFor } from "../src/translate/promotions";
import { fieldLineup, focusForParty } from "../src/translate/standaloneParty";
import { at, get, skill } from "./lightningSetup";
import { base, riding } from "./outriderSetup";
import { canMount, dismount, dropSquares, mount, syncHorses } from "../src/engine/core/riding";
import { openFormation } from "../src/engine/core/formation";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { stepAccess } from "../src/engine/core/reachability";
import { moveLeft } from "../src/engine/core/ice";
import { allAlliesFinished, endPhase, isInBattle, onBoard, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { resolveBattle, tickDowned } from "../src/engine/core/resolution";
import { attackUnit, attackUnitById, hitResult, previewAttack } from "../src/engine/core/combat";
import { previewArea } from "../src/engine/core/area";
import { useItem, useSkill } from "../src/engine/core/skills";
import { raiseShield } from "../src/engine/core/shield";
import { nextEnemyAction } from "../src/engine/core/enemy";

test.each([
  ["unit_scout", 16, 11, "daggers", 5],
  ["unit_guard", 16, 11, "sword", 4],
] as const)("%s promotion, sets, horse, thresholds and saved choice", (ref, a, b, start, baseMove) => {
  const key = ref + ":outrider";
  const rule = selectedPromotion(ref,[key])!;
  expect(rule.needs.stats.map(n => n.value)).toEqual([a,b]);
  const focus = { [ref]: rule.needs.stats.map(n => n.stat) };
  const rider = fieldLineup(base,4,[ref],10,focus,[key]).units[0];
  expect(rider).toMatchObject({ name:"Outrider", promotedLetters:"OR", weapon:{ id:start }, mounted:true });
  expect(qualifies(rule.needs,9,rider.stats)).toBe(false);
  for (const n of rule.needs.stats) expect(qualifies(rule.needs,10,{...rider.stats,[n.stat]:n.value-1})).toBe(false);
  expect([start,...rule.weapons!].sort()).toEqual(["daggers","lance","sword"]);
  for (const weapon of ["daggers","lance","sword"]) {
    const s = fieldLineup(base,4,[ref],20,focus,[key],{ [ref]:weapon });
    const u = s.units[0], horse = s.units.at(-1)!;
    expect(openFormation(s).board.units.filter(u => u.faction==="ally")).toHaveLength(1);
    const blades = weapon==="daggers";
    expect(u.equipment).toEqual(blades ? [] : ["shield"]);
    expect(u.skills.map(sk=>sk.id)).toEqual([...(ref==="unit_scout" ? ["stealth"] : blades ? [] : ["guard_bash","raise_shield"]), "charge", "horsemanship", "ride_through"]);
    expect(moveLeft(u)).toBe(baseMove+Number(blades));
    expect(horse).toMatchObject({ hp:Math.ceil(u.maxHp/2), maxHp:Math.ceil(u.maxHp/2), exactSpeed:u.exactSpeed,
      stats:{ defense:u.stats.defense, resistance:u.stats.resistance, speed:u.stats.speed, range:0, move:0 }, skills:[] });
    expect(onBoard(horse)).toBe(false);
    const foot = dismount({ ...s, phase:"ally", selectedUnitId:u.id }).units[0];
    expect(moveLeft(foot)).toBe(moveLeft(u)-1);
    if (blades) expect([u.stats.range, foot.stats.range]).toEqual([2,1]);
  }
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_: string, v: string) => raw = v, getItem: () => raw });
  try {
    saveStandaloneLineup("the-proving-ground", [ref], 20, focus, [key], { [ref]:"lance" });
    const saved = loadStandaloneLineup("the-proving-ground");
    const picked = eligiblePromotions(saved,20,focusForParty(saved),base);
    expect(picked).toEqual([key]);
    expect(weaponsFor(saved,picked)).toEqual({ [ref]:"lance" });
  } finally { vi.unstubAllGlobals(); }
});

test("Chill halves mounted Move, Frostbound, Frozen and Pin prevent movement", () => {
  const { state, user } = riding();
  user.chill = 1;
  expect(moveLeft(user)).toBe(3);
  for (const chill of [2,3]) {
    user.chill = chill;
    expect(reachableTiles(state,user.id)).toEqual([]);
  }
  user.chill = 0;
  user.pinned = true;
  expect(reachableTiles(state,user.id)).toEqual([]);
});

test("Dismount uses only free route squares within walking distance, leaves action available", () => {
  const { state, user, horse } = riding("sword","guard");
  Object.assign(get(state,"mage"), at(2));
  const moved = moveUnit(state,0,5);
  expect(get(moved,horse.id)).toMatchObject(at(0));
  expect(get(undoMove(moved),horse.id)).toMatchObject(at(4));
  expect(dropSquares(moved,get(moved,user.id))).toEqual([at(3),at(1),at(0)]);
  for (const t of [at(4),at(2),at(1,6),undefined]) expect(dismount(moved,t)).toBe(moved);
  for (const t of [at(3),at(1),at(0)]) {
    const foot = dismount(moved,t);
    expect(get(foot,horse.id)).toMatchObject(t);
    expect(onBoard(get(foot,horse.id))).toBe(t.column!==0);
    expect(get(foot,user.id)).toMatchObject({ hasAttacked:false, hasMoved:true });
  }
});

test("Dismount on the spot, ride another ally's horse and use the remaining mounted Move", () => {
  const { state, horse } = riding("daggers","scout",true,15);
  const foot = dismount(state);
  expect(onBoard(get(foot,horse.id))).toBe(false);
  expect(moveLeft(get(foot,"scout"))).toBe(5);
  Object.assign(get(foot,"guard"), at(2));
  const ready = dismount(syncHorses({ ...moveUnit(foot,4,4), selectedUnitId:"guard" }));
  const arrived = moveUnit(ready,4,5);
  expect(canMount(arrived,get(arrived,"guard"))).toBe(true);
  const up = mount(arrived);
  expect(get(up,"guard")).toMatchObject({ mounted:true, hasAttacked:true, hasMoved:false });
  expect(moveLeft(get(up,"guard"))).toBe(2);
  expect(get(moveUnit(up,4,7),horse.id)).toMatchObject(at(4,7));
  expect(moveUnit(up,4,8)).toBe(up);
});

test("Stealth and a stance dismount in place, horse sheltered until the first step", () => {
  const { state, user, horse } = riding();
  const hidden = useSkill(state,"stealth",user.id);
  expect(get(hidden,user.id).mounted).toBeFalsy();
  expect(onBoard(get(hidden,horse.id))).toBe(false);
  expect(isInBattle(get(moveUnit(hidden,3,5),horse.id))).toBe(true);
  user.skills.push(skill("confront"));
  const guard = raiseShield(state,"up",user.id,"confront");
  expect(get(guard,user.id).mounted).toBeFalsy();
  expect(onBoard(get(guard,horse.id))).toBe(false);
});

test("Ordinary hits, items, Bash, Raise Shield and Wait stay mounted", () => {
  const { state, user, foe } = riding("sword","guard");
  user.hp -= 20;
  user.slots = ["healing_tonic",null];
  for (const s of [attackUnit(state,foe.id),useItem(state,"healing_tonic",user.id),
    useSkill(state,"guard_bash",foe.id),raiseShield(state,"up"),waitUnit(state)]) {
    expect(s).not.toBe(state);
    expect(get(s,user.id).mounted).toBe(true);
    expect(dismount(s)).toBe(s);
  }
});

test.each([false,true])("A successful push separates the pair, blocked = %s", blocked => {
  const { state, user, horse } = riding();
  Object.assign(get(state,"guard"), at(3));
  if (!blocked) Object.assign(get(state,"enemy_fighter"), at(7));
  const next = useSkill({ ...state,selectedUnitId:"guard" },"guard_bash",user.id);
  expect(get(next,user.id).hp).toBeLessThan(user.hp);
  expect(get(next,user.id).column).toBe(blocked ? 4 : 5);
  expect(!!get(next,user.id).mounted).toBe(blocked);
  expect(get(next,horse.id)).toMatchObject(at(4));
  expect(onBoard(get(next,horse.id))).toBe(!blocked);
});

test("Lance thrust gains half again against a mounted rider only", () => {
  const { state, user } = riding();
  const lance = riding("lance","guard").user;
  const foot = get(dismount(state),user.id);
  expect(hitResult(lance,user).damage).toBe(Math.round(hitResult(lance,foot).damage*1.5));
});

test("Horse sheltered in a stack, otherwise an ordinary friendly-fire, healing and movement target", () => {
  const { state, horse, user, foe } = riding();
  const mage = get(state,"mage");
  Object.assign(mage,at(3));
  const blast = previewArea({ ...state,selectedUnitId:"mage" },"mage","flame_cross",at(4))!;
  expect(blast.hits.map(h=>h.hit.id)).toContain(user.id);
  expect(get(blast.result,horse.id).hp).toBe(horse.hp);
  expect(previewAttack(state,"mage",horse.id)).toBeNull();
  const free = moveUnit(dismount(state),4,4);
  expect(stepAccess(free,mage,at(4))).toBe("pass");
  expect(stepAccess(free,foe,at(4))).toBe("blocked");
  expect(previewAttack(free,"mage",horse.id)).toBeTruthy();
  const hit = previewArea({ ...free,selectedUnitId:"mage" },"mage","flame_cross",at(4))!;
  const hp = get(hit.result,horse.id).hp;
  expect(hp).toBeLessThan(horse.hp);
  Object.assign(get(hit.result,"guard"),at(4,6),{ slots:["healing_tonic",null] });
  const healed = useItem({ ...hit.result,selectedUnitId:"guard" },"healing_tonic",horse.id);
  expect(get(healed,horse.id).hp).toBeGreaterThan(hp);
});

test("A free horse may go down, revive or die, and never takes a turn or counts for victory", () => {
  const { state, horse } = riding();
  const s = moveUnit(dismount(state),4,4);
  s.selectedUnitId = null;
  get(s,horse.id).hp = 1;
  expect(selectUnit(s,horse.id)).toBe(s);
  const struck = attackUnitById({ ...s, phase:"enemy" },"enemy_fighter",horse.id);
  expect(get(struck,horse.id).downed).toBe(true);
  Object.assign(get(struck,"fighter"),at(3));
  const revived = useItem({ ...struck,phase:"ally",selectedUnitId:"fighter" },"smelling_salts",horse.id);
  expect(isInBattle(get(revived,horse.id))).toBe(true);
  expect(get(revived,horse.id).hasActed).toBe(true);
  const tick = tickDowned({ ...struck,phase:"ally" });
  expect(get(tickDowned(tick),horse.id).defeated).toBe(true);
  for (const u of s.units) if (u.faction==="ally" && !u.companion) u.defeated = true;
  expect(allAlliesFinished(s)).toBe(false);
  expect(resolveBattle(s).outcome).toBe("defeat");
});

test("Downed rider protects its horse until removed", () => {
  const { state, user, horse } = riding();
  user.hp = 1;
  const down = attackUnitById({ ...state,phase:"enemy" },"enemy_fighter",user.id);
  expect(get(down,user.id).downed).toBe(true);
  expect(onBoard(get(down,horse.id))).toBe(false);
  const tick = tickDowned({ ...down,phase:"ally" });
  expect(onBoard(get(tickDowned(tick),horse.id))).toBe(true);
});

test.each([false,true])("Enemy chooses the horse only when it cannot attack the rider (near %s)", near => {
  const { state, horse } = riding();
  const s = moveUnit(dismount(state),4,4);
  Object.assign(get(s,"scout"),near ? at(5,4) : at(0,0));
  get(s,horse.id).hp = 1;
  get(s,"enemy_fighter").pinned = true;
  s.phase = "enemy";
  const next = nextEnemyAction(s);
  expect(get(next,near ? "scout" : horse.id).hp).toBeLessThan(get(s,near ? "scout" : horse.id).hp);
  if (near) expect(get(next,horse.id).hp).toBe(1);
  expect(get(endPhase(next),horse.id).hasActed).toBe(true);
});

test("Undoing Wait after leaving the horse on a route does not give a second move", () => {
  const { state, horse } = riding();
  const dropped = dismount(moveUnit(state, 1, 5), at(3));
  const after = undoMove(waitUnit(dropped));
  expect(get(after, horse.id)).toMatchObject(at(3));
  expect(get(after, "scout")).toMatchObject({ ...at(1), hasMoved:true, hasActed:false });
  expect(reachableTiles(after, "scout")).toEqual([]);
});
