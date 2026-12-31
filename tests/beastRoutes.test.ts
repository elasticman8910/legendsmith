import { extraPlay } from "./routeActions";
import { dismount } from "../src/engine/core/riding";
import { summarizeBattle } from "../src/translate/battleSummary";
import { get } from "./lightningSetup";
import { expect, test } from "vitest";
import { isInBattle, endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { attackUnit, shotPath, distance } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

type Square = [number, number];
type Play = [id: string, action: string | Square, move?: Square];
type Route = { seed: number; kit: "rend" | "bear" | "revive" | "hawk" | "horse" | "lifeshare" | "horse kick" | "borrowed kick"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { kit: "rend", formation: [[4, 9], [6, 9], [4, 8], [3, 8]], seed: 22, turns: [
    [["fighter", "+walk", [6, 7]], ["mage", [4, 2], [4, 6]], ["guard", "+protect", [5, 7]], ["scout", "+hide", [7, 6]], ["scout_beast", "wait", [1, 6]]],
    [["scout", "enemy_guard", [5, 5]], ["scout_beast", "enemy_guard", [3, 5]], ["fighter", "+spin 5 4", [7, 4]], ["guard", "revive mage", [4, 7]]],
    [["fighter", "revive scout", [5, 6]], ["mage", "+cross 3 5 4 9"], ["guard", "+challenge", [2, 7]]],
    [["guard", "enemy_scout", [1, 6]], ["fighter", "cut enemy_scout", [2, 7]], ["mage", "+walk", [7, 9]], ["scout", "enemy_fighter", [5, 6]]],
    [["guard", "+protect", [3, 7]], ["fighter", "+spin 5 4", [4, 5]], ["mage", [6, 5], [6, 9]]],
    [["mage", "+walk", [4, 8]], ["fighter", "cut enemy_monk", [4, 4]], ["guard", "+challenge", [3, 4]]],
    [["mage", [2, 3], [3, 6]], ["guard", "enemy_monk", [4, 3]], ["fighter", "enemy_monk", [3, 4]]],
    [["guard", "enemy_monk"], ["fighter", "+spin 3 2", [5, 2]]],
  ] },
  { kit: "bear", formation: [[5, 8], [6, 9], [2, 8], [3, 8]], seed: 102, turns: [
    [["mage", [3, 3], [2, 6]], ["fighter", "+spin 5 3", [5, 4]], ["unit_monk_beast", "maul enemy_guard", [3, 4]], ["unit_monk", "+walk", [3, 5]], ["guard", "+protect", [4, 8]]],
    [["mage", "+storm enemy_guard"], ["guard", "+challenge", [4, 5]], ["unit_monk_beast", "enemy_monk"], ["unit_monk", "enemy_guard", [2, 3]]],
    [["guard", "revive fighter", [4, 3]], ["unit_monk_beast", "enemy_fighter", [4, 5]], ["unit_monk", "enemy_scout", [4, 4]]],
    [["guard", "+protect", [5, 4]], ["unit_monk", "+recover"], ["fighter", "+spin 7 0", [6, 1]], ["mage", [7, 6], [4, 7]]],
    [["guard", "enemy_fighter", [5, 6]], ["unit_monk", "+walk", [3, 6]], ["fighter", "cut enemy_monk", [5, 0]]],
    [["guard", "+protect", [3, 7]], ["unit_monk", "+walk", [3, 2]], ["fighter", "enemy_monk", [8, 0]]],
    [["fighter", "+spin 5 2", [5, 1]], ["unit_monk", "enemy_scout", [4, 3]], ["guard", "+walk", [4, 5]]],
    [["guard", "+challenge", [4, 2]], ["unit_monk", "+recover"]],
    [["unit_monk", "+walk", [3, 0]], ["guard", "+protect", [3, 1]]],
    [["guard", "enemy_scout", [2, 1]], ["unit_monk", "enemy_scout"]],
  ] },
  { kit: "revive", formation: [[4, 8], [3, 8], [5, 9], [2, 8]], seed: 102, turns: [
    [["scout_beast", "wait", [2, 6]], ["scout", "wait", [3, 7]], ["guard", "+protect", [4, 6]], ["mage", [4, 3], [4, 7]], ["fighter", "+spin 5 4", [5, 5]]],
    [["scout", "enemy_fighter"], ["fighter", "cut enemy_fighter", [3, 5]], ["mage", "+storm enemy_guard"], ["guard", "revive scout_beast", [2, 7]]],
    [["scout", "enemy_guard", [1, 8]], ["scout_beast", "enemy_guard", [0, 7]], ["guard", "+challenge", [2, 8]], ["fighter", "revive mage", [5, 7]]],
    [["mage", [4, 8], [7, 7]], ["fighter", "+spin 1 6", [3, 6]], ["scout", "enemy_monk"], ["guard", "enemy_monk", [2, 7]]],
    [["guard", "enemy_monk"], ["scout", "enemy_monk", [0, 7]], ["fighter", "cut enemy_monk", [1, 6]], ["mage", "+storm enemy_guard", [6, 8]]],
    [["fighter", "enemy_monk", [0, 9]]],
  ] },
  { kit: "hawk", formation: [[2, 9], [7, 8], [5, 9], [6, 8]], seed: 22, turns: [
    [["mage", [5, 3], [6, 6]], ["scout_beast", "enemy_mage", [5, 3]], ["scout", "+hide", [5, 4]], ["guard", "+protect", [5, 7]], ["fighter", "+spin 2 4", [2, 5]]],
    [["scout_beast", "dive enemy_scout", [1, 3]], ["scout", "enemy_fighter", [3, 3]], ["guard", "+challenge", [2, 7]], ["fighter", "cut enemy_fighter"]],
    [["fighter", "enemy_monk", [3, 1]], ["guard", "+protect"], ["scout", "enemy_monk", [2, 2]], ["scout_beast", "enemy_monk", [4, 2]], ["mage", "+cross 3 6 6 9"]],
    [["mage", "+storm enemy_guard", [9, 9]], ["scout", "enemy_monk"], ["scout_beast", "enemy_monk", [3, 3]], ["guard", "+walk", [4, 8]]],
    [["scout", "enemy_monk"], ["scout_beast", "enemy_monk"], ["guard", "+challenge", [7, 8]]],
    [["scout", "enemy_monk"], ["guard", "revive mage", [8, 9]]],
    [["mage", "+cross 7 8 6 9"], ["scout", "enemy_monk", [4, 2]], ["guard", "enemy_guard", [8, 8]]],
    [["mage", "+storm enemy_guard", [6, 6]], ["guard", "enemy_guard", [9, 7]], ["scout", "+walk", [5, 4]]],
    [["mage", "enemy_guard"], ["scout", "enemy_guard", [7, 5]], ["guard", "enemy_guard", [8, 6]]],
    [["scout", "enemy_guard"], ["guard", "enemy_guard"]],
    [["scout", "enemy_guard"]],
  ] },
  { kit: "horse", formation: [[5, 8], [6, 8], [3, 8], [5, 9]], seed: 22, turns: [
    [["mage", [6, 3], [6, 7]], ["fighter", "+spin 5 2", [5, 4]], ["guard", "+protect", [5, 6]], ["scout", "+walk", [4, 5]]],
    [["mage", "+storm enemy_guard", [4, 6]], ["scout", "enemy_fighter", [3, 1]], ["guard", "+challenge", [4, 4]]],
    [["guard", "revive fighter", [5, 3]], ["scout", "enemy_fighter"], ["mage", "enemy_fighter", [4, 3]]],
    [["scout", "enemy_guard"], ["mage", "+cross 4 5 1 3"], ["guard", "enemy_scout", [5, 4]], ["fighter", "+spin 4 3", [4, 3]]],
    [["fighter", "cut enemy_guard", [5, 2]], ["mage", "+walk", [2, 5]], ["scout", "enemy_monk", [6, 3]], ["guard", "+challenge", [5, 5]]],
    [["mage", [6, 6], [3, 7]], ["scout", "enemy_monk", [6, 6]], ["guard", "enemy_monk"], ["fighter", "enemy_monk", [6, 4]]],
    [["scout", "enemy_monk", [7, 6]], ["mage", "enemy_monk", [6, 7]]],
  ] },
  { kit: "lifeshare", formation: [[3, 8], [3, 9], [5, 8], [6, 8]], seed: 103, turns: [
    [["scout_beast", "enemy_mage", [6, 3]], ["scout", "+hide", [5, 4]], ["mage", [5, 2], [6, 5]], ["fighter", "+spin 3 2", [3, 4]], ["guard", "+protect", [4, 7]]],
    [["scout", "lifeshare scout_beast"]],
    [["mage", "+cross 7 2 6 8"], ["fighter", "enemy_fighter", [6, 2]], ["scout", "enemy_fighter", [7, 1]], ["guard", "+challenge", [6, 6]]],
    [["mage", "enemy_monk", [6, 7]], ["fighter", "+spin 5 5", [5, 5]], ["scout", "+hide"], ["guard", "enemy_monk", [5, 7]]],
    [["mage", [6, 6], [6, 9]], ["fighter", "cut enemy_monk", [6, 6]], ["scout", "enemy_guard", [4, 2]], ["guard", "enemy_monk"]],
    [["mage", "enemy_monk", [6, 7]], ["fighter", "+walk", [4, 4]], ["guard", "+protect", [4, 5]]],
    [["fighter", "revive scout", [5, 2]], ["mage", "+storm enemy_monk", [6, 5]], ["guard", "+challenge", [5, 3]]],
    [["guard", "enemy_monk", [5, 6]], ["scout", "+hide"], ["fighter", "+spin 7 6", [7, 4]]],
    [["scout", "enemy_monk", [7, 4]], ["guard", "revive mage", [6, 6]]],
    [["guard", "+challenge", [4, 5]], ["scout", "+hide", [5, 6]], ["mage", "+cross 5 4 6 2"]],
    [["guard", "enemy_guard"], ["scout", "enemy_guard", [5, 4]], ["mage", "enemy_guard", [6, 4]]],
  ] },
  { kit: "horse kick", formation: [[4, 8], [5, 8], [3, 8], [6, 8]], seed: 103, turns: [
    [["scout", "+hide", [5, 4]], ["scout_horse", "kick enemy_mage", [4, 3]], ["mage", [6, 2], [6, 6]], ["fighter", "+spin 3 4", [3, 6]], ["guard", "+protect", [4, 6]]],
    [["scout", "enemy_fighter", [4, 1]], ["fighter", "revive scout_horse", [5, 3]]],
    [["scout", "enemy_fighter", [2, 1]], ["guard", "revive mage", [6, 7]], ["fighter", "cut enemy_monk", [5, 5]]],
    [["scout", "enemy_fighter", [1, 2]], ["fighter", "+spin 7 5", [6, 4]], ["guard", "+challenge"]],
    [["scout", "+hide", [6, 2]], ["fighter", "cut enemy_monk", [5, 6]], ["guard", "enemy_monk"]],
    [["scout", "enemy_monk", [7, 6]], ["fighter", "enemy_monk", [6, 5]], ["guard", "enemy_monk"]],
    [["guard", "+challenge", [5, 7]], ["scout", "enemy_monk", [4, 5]], ["fighter", "cut enemy_guard", [6, 7]]],
    [["scout", "+hide", [6, 8]], ["fighter", "+spin 5 9", [6, 9]], ["guard", "+protect", [6, 9]]],
    [["fighter", "cut enemy_guard", [5, 7]]],
  ] },
  { kit: "borrowed kick", formation: [[7, 8], [4, 8], [2, 8], [4, 9]], seed: 22, turns: [
    [["scout", "kick enemy_guard", [2, 3]], ["scout_horse", "wait"], ["fighter", "+spin 5 4", [6, 5]], ["guard", "+protect", [4, 7]], ["mage", [4, 3], [4, 6]]],
    [["mage", "+attack enemy_scout 4 9"], ["fighter", "enemy_scout", [4, 5]], ["scout", "enemy_fighter", [1, 4]], ["scout_horse", "enemy_fighter", [2, 3]]],
    [["mage", [4, 5], [3, 7]], ["scout_horse", "enemy_fighter", [0, 3]], ["guard", "revive fighter", [4, 6]]],
    [["scout_horse", "enemy_fighter", [2, 2]], ["mage", "+storm enemy_monk", [5, 6]], ["guard", "+challenge", [4, 3]], ["fighter", "revive scout", [2, 4]]],
    [["guard", "+protect", [4, 6]], ["scout", "+hide", [3, 3]], ["mage", [4, 1], [5, 4]], ["fighter", "cut enemy_guard"]],
    [["mage", "+attack enemy_monk 5 7"], ["fighter", "+spin 4 2", [3, 2]], ["scout", "enemy_monk", [6, 2]], ["guard", "+walk", [3, 4]]],
    [["fighter", "cut enemy_guard", [3, 3]], ["mage", [4, 2], [4, 5]], ["scout", "enemy_guard", [3, 1]]],
  ] },
];

function act(s: BattleState, [id, action, move]: Play, drop: boolean) {
  let state = selectUnit(s, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    state = moveUnit(state, ...move);
    expect(state.units.find(u => u.id === id)).toMatchObject({ column: move[0], row: move[1] });
  }
  if (drop) {
    const rider = get(state, id);
    expect(rider.mounted && rider.hasMoved).toBe(true);
    state = dismount(state, rider.rideRoute![0]);
    expect(get(state, id).mounted).toBeFalsy();
  }
  if (typeof action === "string" && action.startsWith("+")) return extraPlay(state, id, action);
  if (typeof action !== "string") return previewArea(state, id, "flame_cross", { column: action[0], row: action[1] })!.result;
  const [verb, target] = action.split(" ");
  switch (verb) {
    case "wait": return waitUnit(state);
    case "dive": {
      const hawk = get(state, id);
      const assassin = get(state, target);
      expect(state.log.some(e => e.type === "keen_eyes" && e.unitId === id && e.targetId === target)).toBe(true);
      expect(assassin.stealth).toBeUndefined();
      expect(shotPath(hawk, assassin).some(tile => state.units.some(u => isInBattle(u) && !distance(tile,u)))).toBe(true);
      return useSkill(state, "dive", target);
    }
    case "lifeshare": return useSkill(state, "lifeshare", target);
    case "kick": {
      const attacker = get(state, id);
      expect(attacker.mounted).toBeFalsy();
      const struck = useSkill(state, "kick", target);
      expect(get(struck, target).hp).toBeLessThan(get(state, target).hp);
      if (state.turn === 1 && attacker.companion) {
        const ally = get(state, attacker.companion.ownerId);
        expect(distance(ally, get(state, target))).toBe(1);
        expect(distance(ally, get(struck, target))).toBe(2);
      }
      return struck;
    }
    case "maul": return useSkill(state, "maul", target);
    case "raise": return raiseShield(state, "up");
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 $kit against the default five", ({ seed, kit, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const ref = kit === "bear" ? "unit_monk" : "unit_scout";
  const owner = kit === "bear" ? ref : "scout";
  const kickRoute = kit === "horse kick" || kit === "borrowed kick";
  const pet = owner + (kickRoute ? "_horse" : "_beast");
  const team = defaultTicks(base).map(id => id === "unit_scout" ? ref : id);
  const initial = fieldLineup(base, 4, team, 20, { [ref]: ["hp","speed"] },
    team.map(id => id === ref ? id + ":beastmaster" : id), {}, undefined, undefined, undefined,
    { [ref]: kickRoute ? "horse" : kit === "horse" || kit === "hawk" || kit === "bear" ? kit : "wolf" });
  let guarded = false, mauled = false, revived = false, regained = false, shared = false;
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing, unit), { column, row });
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  for (const [i, actions] of turns.entries()) {
    if (i) {
      state = endPhase(state);
    }
    if (state.phase === "enemy") {
      for (let n = 0; n < 20; n++) {
        const next = nextEnemyAction(state);
        if (next === state) break;
        guarded ||= !get(state,owner).hideSpent && !!get(next,owner).hideSpent &&
          get(next,owner).hp < get(state,owner).hp;
        state = next;
      }
      state = endPhase(state);
    }
    for (const play of actions) {
      const next = act(state, play, kickRoute && !i && play[0] === owner);
      expect(next).not.toBe(state);
      if (play[1] === "lifeshare " + pet) {
        expect(get(state,pet).downed).toBe(true);
        expect(get(next,pet).hp).toBe(Math.ceil(get(state,owner).maxHp / 5));
        expect(get(next,owner).skills.some(s => s.id === "rend")).toBe(true);
      }
      if (play[0] === pet && String(play[1]).startsWith("maul ")) {
        mauled ||= !!get(next,String(play[1]).split(" ")[1]).pinned;
      }
      if (kit !== "hawk" && play[1] === "revive " + pet) {
        expect(get(state,pet).downed).toBe(true);
        const retained = [kit === "bear" ? "recovery" : "stealth", "tamer", "lifeshare"];
        const borrowed = kickRoute ? ["fleet", "kick"] : kit === "bear" ? ["thick_hide", "maul", "roar"] : ["rend", "pounce", "pack_tactics"];
        expect(get(state,owner).skills.map(s => s.id)).toEqual(retained);
        expect(get(next,owner).skills.map(s => s.id)).toEqual([...retained, ...borrowed]);
        revived = !get(next,pet).downed;
      }
      if (play[0] === owner || play[0] === pet) {
        const target = get(next,String(play[1]));
        if (target?.bleed && target.bleed > (get(state,target.id).bleed ?? 0)) {
          regained ||= revived && play[0] === owner;
          shared ||= target.bleed === 3 && next.log.some(e => e.type === "attack" && e.turn === state.turn &&
            e.targetId === target.id && e.bleedHits && e.attackerId === (play[0] === pet ? owner : pet));
        }
      }
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  const summary = summarizeBattle(state);
  if (!summary.ok) throw new Error(summary.error);
  expect(Object.keys(summary.summary.unit_fates)).toHaveLength(9);
  if (kickRoute) expect(state.log.some(e => e.type === "attack" && e.skill === "Kick" && e.turn === 1 &&
    e.attackerId === (kit === "horse kick" ? pet : owner))).toBe(true);
  if (kit === "horse") expect(get(state,owner).mounted).toBe(true);
  if (kit === "hawk") expect(state.log.some(e => e.type === "attack" && e.skill === "Dive" &&
    e.attackerId === pet && e.targetId === "enemy_scout" && e.damage > 0)).toBe(true);
  if (kit === "lifeshare") expect(state.log.some(e => e.type === "aid" && e.skill === "Lifeshare" && e.targetId === pet)).toBe(true);
  if (kit === "rend") expect(shared).toBe(true);
  if (kit === "bear") expect({ guarded, mauled }).toEqual({ guarded:true, mauled:true });
  if (kit === "revive") expect(regained).toBe(true);
});
