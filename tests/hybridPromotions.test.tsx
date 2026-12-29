import { priorityAction } from "./priorityAction";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { SkillPanel } from "../components/BattleSkills";
import { toggleFocus } from "../components/FocusPicker";
import { shieldTap } from "../components/gridTap";
import { PromotionPanel } from "../components/PromotionPanel";
import { ShieldChoice } from "../components/Shield";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { attackDestination, inspectionArea } from "../src/engine/core/boardReach";
import { attackUnitById, hitResult, pushPlan } from "../src/engine/core/combat";
import { enemyReach } from "../src/engine/core/enemyReach";
import { heldTiles } from "../src/engine/core/facing";
import { moveUnitById, reachableTiles, undoMove } from "../src/engine/core/movement";
import { canRaiseShield, hasWaitChoice, raiseShield } from "../src/engine/core/shield";
import { previewSkillById, skillOptions } from "../src/engine/core/skills";
import { starts } from "../src/engine/scene/skillClip";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { changePromotion, eligiblePromotions, promotionKey, selectedPromotion } from "../src/translate/promotions";
import { presentations } from "../src/translate/skillRegistry";
import { fieldLineup, focusForParty } from "../src/translate/standaloneParty";

const battle = "the-proving-ground";
const base = prepareBattle(battle)!.initialState!;
const tile = (column: number, row: number) => ({ column, row });
const unit = (state: BattleState, id: string) => state.units.find(u => u.id === id)!;
const cases = [
  ["unit_fighter", "unit_fighter_speed", "knight", "attack", "defense", "sword", ["sweep", "guarded_strike"]],
  ["unit_guard", "unit_guard_hp", "knight", "defense", "attack", "sword", ["guard_bash", "raise_shield", "guarded_strike"]],
  ["unit_guard", "unit_guard_hp", "sentinel", "defense", "hp", "sword", ["guard_bash", "raise_shield", "confront"]],
  ["unit_monk", "unit_monk_defense", "sentinel", "hp", "defense", "fists", ["recovery", "confront"]],
] as const;

for (const [id, variant, hybrid, first, second, weapon, skills] of cases) {
  test(id + " and variant qualify for " + hybrid + " at 10 and keep only their own starting kit", () => {
    const pair = toggleFocus([first], second);
    const party = [id, variant];
    const focus = { [id]: pair, [variant]: pair };
    const promotions = party.map(key => promotionKey(key, hybrid));
    expect(eligiblePromotions({ promotions }, 5, focus, base)).toEqual([]);
    expect(eligiblePromotions({ promotions }, 10, focus, base)).toEqual(promotions);
    const before = fieldLineup(base, 4, party, 10, focus);
    const after = fieldLineup(base, 4, party, 10, focus, promotions);
    expect(after.units.map(u => u.stats)).toEqual(before.units.map(u => weapon === "fists" && u.faction === "ally" ? { ...u.stats, move: 4 } : u.stats));
    for (const member of after.units.slice(0,2)) {
      expect(member.weapon?.id).toBe(weapon);
      expect(member.skills.map(s => s.id)).toEqual(skills);
      expect(member.promotedLetters).toBe(hybrid === "knight" ? "KN" : "SN");
      expect(canRaiseShield(member)).toBe(id === "unit_guard");
    }
    expect(after.units.slice(2).map(u => u.promotedLetters)).toEqual(["SL","GD","AS","AR","JU"]);
  });
}

afterEach(() => vi.unstubAllGlobals());

test("one promotion at a time, Undo, loss of eligibility and old and new saved choices", () => {
  const id = "unit_guard";
  const focus = focusForParty();
  const knight = promotionKey(id,"knight");
  const sentinel = promotionKey(id,"sentinel");
  const stats = fieldLineup(base,4,[id],20).units[0].stats;
  const panel = (choices: string[]) => renderToStaticMarkup(<PromotionPanel id={id} stats={stats} level={20}
    choice={{ active: !!choices.length, promotion: selectedPromotion(id,choices) }} />);
  for (const name of ["Guardian","Knight","Sentinel"]) expect(panel([])).toContain("Promote to " + name);
  const values = new Map<string,string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key,value),
  });
  for (const key of [id,knight,sentinel]) {
    const chosen = changePromotion([],id,key);
    saveStandaloneLineup(battle,[id],20,focus,chosen);
    const loaded = eligiblePromotions(loadStandaloneLineup(battle),20,focus,base);
    expect(loaded).toEqual([key]);
    expect(panel(loaded)).toContain("Undo");
    expect(panel(loaded)).not.toContain("Promote to");
    expect(changePromotion(loaded,id)).toEqual([]);
  }
  expect(selectedPromotion(id,[id])?.name).toBe("Guardian");
  expect(eligiblePromotions({ promotions: [knight,sentinel] },20,focus,base)).toEqual([knight]);
  expect(eligiblePromotions({ promotions: [knight] },10,focus,base)).toEqual([]);
  expect(eligiblePromotions({ promotions: [sentinel] },5,focus,base)).toEqual([]);
});

function duel(id: string, hybrid: string) {
  const s = fieldLineup(base,4,[id],20,{},[promotionKey(id,hybrid)]);
  const user = s.units[0], foe = unit(s,"enemy_monk");
  Object.assign(user,tile(4,4),{ facing: "down" });
  Object.assign(foe,tile(5,2));
  s.units = [user,foe];
  s.phase = "ally";
  s.selectedUnitId = user.id;
  return { s, user, foe };
}

test.each(["ally","enemy"] as const)("Guarded Strike by %s hits once, faces, guards and ends the turn", side => {
  const { s, user, foe } = duel("unit_fighter","knight");
  Object.assign(user, { exactSpeed: 99 });
  Object.assign(foe,tile(5,4));
  user.faction = s.phase = side;
  foe.faction = side === "ally" ? "enemy" : "ally";
  const id = "guarded_strike";
  const preview = previewSkillById(s,user.id,id,foe.id)!;
  expect(renderToStaticMarkup(<SkillPanel state={s} actionId={id} user={user} item={false} preview={preview} />))
    .toContain("Shield raised toward the target");
  const normal = hitResult(user,foe,true);
  expect(normal.secondDamage).toBeGreaterThan(0);
  const result = preview.result;
  expect(unit(result,foe.id).hp).toBe(foe.hp - normal.damage);
  const knight = unit(result,user.id);
  expect(knight).toMatchObject({ facing:"right", hasActed:true, cooldowns:{ guarded_strike:1 } });
  expect(hitResult(foe,knight).damage).toBe(Math.round(hitResult(foe,user).damage/2));
  expect(pushPlan(result,foe,knight).blocked).toBe(true);
  expect(presentations.get(id)?.pose).toBe("strike");
  expect(starts(s,result)).toEqual([]);
  const next = endPhase(endPhase(result));
  expect(unit(next,user.id).shield).toBeUndefined();
  expect(skillOptions(next,user.id,id)).toEqual([]);
  expect(skillOptions(endPhase(endPhase(next)),user.id,id)).toHaveLength(1);
});

test("Confront shares the Wait direction picker and Undo without granting Raise Shield", () => {
  for (const id of ["unit_guard","unit_monk"]) {
    const { s, user } = duel(id,"sentinel");
    const card = renderToStaticMarkup(<ShieldChoice unit={user} wait={vi.fn()} aim={vi.fn()} cancel={vi.fn()} />);
    expect(hasWaitChoice(user)).toBe(true);
    expect(card).toContain("Confront");
    expect(card.includes("Raise Shield")).toBe(id === "unit_guard");
    const tap = { ...tile(4,3), time:100 };
    const held = shieldTap(s,user,"down",tap,{ ...tap,time:200 },"confront")!.state;
    expect(unit(held,user.id)).toMatchObject({ facing:"up", hasActed:true });
    expect(starts(s,held)[0].presentation).toEqual(presentations.get("confront"));
    const undone = unit(undoMove(held),user.id);
    expect(undone.confronting).toBeUndefined();
    expect(undone.facing).toBe("down");
  }
});

test("Confront stops entry even after Stealth, permits attacks and leaving, and gives no protection", () => {
  const { s, user, foe } = duel("unit_monk","sentinel");
  const next = endPhase(raiseShield(s,"up",user.id,"confront"));
  const holder = unit(next,user.id);
  expect(heldTiles(holder)).toEqual(expect.arrayContaining([tile(3,4),tile(5,4),tile(4,3),tile(4,5)]));
  const front = { ...foe,...tile(4,3) };
  expect(hitResult(front,holder).damage).toBe(hitResult(front,user).damage);
  expect(pushPlan(next,front,holder).blocked).toBe(false);
  for (const stealth of [undefined,{hidden:false, bonus:.5}]) {
    unit(next,foe.id).stealth = stealth;
    expect(reachableTiles(next,foe.id)).toContainEqual(tile(5,4));
    expect(inspectionArea(next,foe.id)!.move).not.toContainEqual(tile(5,5));
    expect(enemyReach(next)).not.toContainEqual(tile(5,6));
    expect(moveUnitById(next,foe.id,tile(5,5))).toBe(next);
    const moved = moveUnitById(next,foe.id,tile(5,4));
    expect(attackUnitById(moved,foe.id,user.id).log.at(-1)).toMatchObject({type:"attack"});
  }
  Object.assign(unit(next,foe.id),tile(5,4));
  expect(reachableTiles(next,foe.id)).toContainEqual(tile(5,5));
  expect(unit(endPhase(next),user.id).confronting).toBeUndefined();
});

test("enemy cannot walk through Confront to finish a weaker target", () => {
  const { s, user, foe } = duel("unit_guard","sentinel");
  const weak = { ...user, id:"weak", hp:1, ...tile(5,6) };
  s.units.push(weak);
  const play = (state: BattleState) => unit(priorityAction(endPhase(state)),foe.id);
  expect(play(s)).toMatchObject(tile(5,5));
  const stopped = play(raiseShield(s,"up",user.id,"confront"));
  expect([tile(5,4),tile(4,3)]).toContainEqual(tile(stopped.column,stopped.row));
});

test("an opposing Sentinel stops move-then-attack too", () => {
  const { s, user, foe } = duel("unit_guard","sentinel");
  user.faction = s.phase = "enemy";
  foe.faction = "ally";
  const target = { ...user, id:"target", ...tile(5,6) };
  s.units.push(target);
  const plan = (state: BattleState) => attackDestination({ ...endPhase(state), selectedUnitId: foe.id },target.id);
  expect(plan(s)).toEqual(tile(5,5));
  expect(plan(raiseShield(s,"up",user.id,"confront"))).toBeNull();
});

test("ending Confront does not skip Recovery or a Stealth reveal", () => {
  const { s, user } = duel("unit_monk","sentinel");
  Object.assign(user,{ hp:1, recovery:.2, stealth:{ hidden:true,bonus:.5 } });
  const next = endPhase(endPhase(raiseShield(s,"left",user.id,"confront")));
  const healed = unit(next,user.id);
  expect(healed.confronting).toBeUndefined();
  expect(healed.hp).toBe(1 + Math.round(user.maxHp*.2));
  expect(healed.stealth?.hidden).toBe(false);
});
