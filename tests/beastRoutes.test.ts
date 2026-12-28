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
    [["scout_beast", "enemy_mage", [5, 3]], ["scout", "+hide", [3, 5]], ["mage", [4, 2], [4, 6]], ["fighter", "+walk", [5, 6]], ["guard", "+protect", [5, 7]]],
    [["scout", "enemy_fighter", [4, 2]], ["fighter", "+spin 4 4", [4, 5]], ["mage", "+storm enemy_monk", [3, 4]], ["guard", "+challenge", [4, 5]]],
    [["scout", "enemy_fighter", [5, 6]], ["fighter", "revive mage", [2, 4]], ["mage", [3, 3], [4, 6]], ["guard", "revive scout_beast", [4, 3]]],
    [["scout_beast", "enemy_monk", [6, 2]], ["scout", "enemy_monk", [4, 2]], ["guard", "enemy_monk", [5, 1]], ["mage", "enemy_monk", [4, 3]], ["fighter", "cut enemy_monk", [5, 3]]],
    [["scout", "+hide", [7, 2]], ["scout_beast", "enemy_guard", [8, 0]], ["fighter", "+spin 9 1", [9, 3]], ["mage", [9, 1], [7, 3]]],
  ] },
  { kit: "bear", formation: [[5, 8], [6, 9], [2, 8], [3, 8]], seed: 102, turns: [
    [["unit_monk", "wait"], ["unit_monk_beast", "maul enemy_guard", [3, 4]], ["guard", "+protect", [4, 8]], ["fighter", "+spin 4 3", [4, 5]], ["mage", [5, 4], [5, 8]]],
    [["unit_monk", "+walk", [2, 6]], ["unit_monk_beast", "enemy_scout"], ["fighter", "cut enemy_scout"], ["guard", "+walk", [4, 6]], ["mage", "+storm enemy_fighter", [5, 5]]],
    [["unit_monk_beast", "enemy_monk"], ["unit_monk", "enemy_monk", [2, 3]], ["mage", [6, 2], [5, 3]], ["guard", "+challenge", [3, 5]]],
    [["unit_monk", "enemy_monk", [4, 4]], ["unit_monk_beast", "maul enemy_monk", [4, 6]], ["mage", "enemy_monk", [5, 6]], ["guard", "revive fighter", [3, 3]]],
    [["unit_monk_beast", "enemy_monk"], ["unit_monk", "enemy_monk"], ["fighter", "+spin 8 1", [8, 3]], ["guard", "enemy_monk", [3, 5]], ["mage", [5, 5], [7, 7]]],
    [["unit_monk", "enemy_monk", [5, 4]], ["unit_monk_beast", "enemy_monk", [6, 5]]],
  ] },
  { kit: "revive", formation: [[4, 8], [3, 8], [5, 9], [2, 8]], seed: 102, turns: [
    [["scout_beast", "wait", [4, 6]], ["scout", "enemy_mage", [5, 4]], ["fighter", "+spin 3 5", [2, 6]], ["mage", [4, 3], [2, 5]], ["guard", "+challenge", [4, 7]]],
    [["scout", "enemy_fighter"], ["scout_beast", "wait", [6, 5]], ["mage", "+storm enemy_guard", [2, 2]], ["guard", "+protect", [3, 6]]],
    [["scout", "enemy_fighter", [7, 6]], ["scout_beast", "enemy_scout"], ["fighter", "cut enemy_scout", [5, 4]], ["mage", [6, 0], [2, 0]]],
    [["scout_beast", "+walk", [5, 2]], ["scout", "+hide", [7, 3]], ["mage", "enemy_monk", [2, 1]], ["guard", "+protect", [4, 4]], ["fighter", "+spin 8 1", [8, 3]]],
    [["scout", "enemy_monk", [4, 1]], ["fighter", "revive scout_beast", [6, 2]]],
    [["scout", "enemy_monk", [3, 0]], ["scout_beast", "enemy_monk", [4, 1]]],
  ] },
  { kit: "hawk", formation: [[3, 8], [7, 8], [5, 9], [6, 9]], seed: 22, turns: [
    [["scout_beast", "wait", [4, 6]], ["scout", "enemy_mage", [5, 4]], ["guard", "+protect", [6, 8]], ["mage", "+storm enemy_mage", [6, 6]], ["fighter", "+spin 4 3", [4, 5]]],
    [["scout_beast", "wait", [2, 6]], ["scout", "enemy_fighter", [3, 2]], ["mage", [4, 1], [4, 5]], ["guard", "+challenge", [4, 7]]],
    [["scout", "enemy_monk"], ["scout_beast", "dive enemy_scout", [5, 6]], ["mage", "enemy_scout", [5, 7]], ["guard", "revive fighter", [4, 4]]],
    [["scout_beast", "wait"], ["scout", "enemy_monk", [2, 0]], ["mage", [0, 9], [4, 9]], ["fighter", "+spin 1 1", [3, 1]], ["guard", "+protect", [5, 5]]],
    [["scout_beast", "+walk", [6, 1]], ["fighter", "revive scout", [2, 1]]],
    [["scout", "enemy_monk"], ["scout_beast", "enemy_monk", [1, 1]], ["guard", "+challenge", [6, 3]], ["fighter", "cut enemy_monk", [0, 0]], ["mage", "+walk", [5, 7]]],
    [["scout", "enemy_monk"], ["scout_beast", "wait"], ["mage", [9, 4], [8, 7]], ["guard", "+bash enemy_guard", [8, 3]], ["fighter", "+walk", [3, 1]]],
    [["scout_beast", "+walk", [6, 2]], ["scout", "+hide", [6, 1]], ["fighter", "+spin 8 1", [7, 1]]],
  ] },
  { kit: "horse", formation: [[5, 8], [6, 8], [3, 8], [5, 9]], seed: 22, turns: [
    [["scout", "+walk", [6, 6]], ["mage", [5, 2], [5, 6]], ["fighter", "+spin 5 2", [5, 4]], ["guard", "+protect", [6, 7]]],
    [["scout", "enemy_fighter", [6, 0]], ["mage", "+storm enemy_scout", [5, 7]], ["guard", "+challenge", [6, 4]]],
    [["scout", "enemy_monk", [9, 0]], ["guard", "revive fighter", [5, 3]]],
    [["scout", "enemy_monk", [7, 1]], ["mage", [9, 5], [7, 7]], ["fighter", "cut enemy_monk", [7, 0]], ["guard", "+protect", [4, 3]]],
    [["scout", "enemy_monk", [8, 3]], ["guard", "+challenge", [1, 3]], ["mage", "+walk", [7, 5]], ["fighter", "+spin 7 1"]],
    [["scout", "enemy_monk", [8, 0]], ["fighter", "cut enemy_monk", [7, 2]], ["guard", "enemy_guard", [1, 2]], ["mage", "+walk", [4, 5]]],
    [["scout", "+walk", [5, 2]], ["mage", [0, 3], [1, 5]], ["fighter", "+walk", [3, 2]], ["guard", "+bash enemy_guard"]],
    [["scout", "enemy_guard", [0, 1]], ["guard", "+challenge", [0, 2]], ["mage", "enemy_guard", [1, 3]], ["fighter", "+spin 2 1", [1, 0]]],
  ] },
  { kit: "lifeshare", formation: [[3, 8], [3, 9], [5, 8], [6, 8]], seed: 103, turns: [
    [["scout", "+hide", [5, 6]], ["scout_beast", "enemy_mage", [5, 2]], ["fighter", "+spin 4 4", [4, 6]], ["guard", "+protect", [5, 8]], ["mage", [6, 1], [6, 5]]],
    [["scout", "enemy_fighter", [3, 3]], ["scout_beast", "wait", [5, 0]], ["fighter", "cut enemy_fighter"], ["guard", "+walk", [5, 6]], ["mage", "+storm enemy_scout", [3, 5]]],
    [["scout", "lifeshare scout_beast", [5, 2]]],
    [["scout", "+hide"], ["guard", "revive mage", [4, 5]]],
    [["scout", "enemy_monk"], ["guard", "+challenge", [5, 3]], ["mage", [6, 1], [4, 3]]],
    [["scout", "enemy_monk", [7, 3]], ["mage", "enemy_monk", [6, 2]], ["guard", "enemy_monk"]],
    [["scout", "enemy_monk", [6, 4]], ["mage", "+storm enemy_guard"], ["guard", "enemy_monk"]],
    [["scout", "enemy_monk", [6, 1]], ["guard", "+challenge", [7, 3]]],
    [["scout", "enemy_monk", [6, 2]], ["guard", "+bash enemy_monk", [6, 4]]],
    [["scout", "enemy_monk", [5, 1]], ["guard", "enemy_guard", [6, 1]]],
    [["scout", "enemy_guard"], ["guard", "+challenge", [4, 0]]],
    [["scout", "enemy_guard"], ["guard", "+protect", [4, 1]]],
    [["scout", "enemy_guard", [6, 0]], ["guard", "enemy_guard", [5, 1]]],
    [["scout", "+hide"], ["guard", "+challenge", [7, 0]]],
    [["scout", "enemy_guard"]],
  ] },
  { kit: "horse kick", formation: [[4, 8], [5, 8], [7, 8], [2, 9]], seed: 103, turns: [
    [["scout", "wait", [6, 3]], ["scout_horse", "kick enemy_mage", [5, 4]], ["fighter", "+spin 4 2", [4, 4]], ["guard", "+protect", [3, 9]]],
    [["mage", "+storm enemy_scout", [5, 9]], ["fighter", "cut enemy_mage", [7, 1]]],
    [["fighter", "revive scout", [6, 4]], ["guard", "revive mage", [4, 9]]],
    [["scout", "enemy_monk"], ["fighter", "cut enemy_fighter"], ["mage", [7, 5], [7, 9]], ["guard", "+protect", [6, 9]]],
    [["scout", "enemy_fighter", [8, 4]], ["mage", "+walk", [8, 7]], ["guard", "+walk", [7, 7]]],
    [["mage", "+storm enemy_guard", [7, 6]], ["guard", "+challenge", [8, 5]]],
    [["guard", "enemy_monk"]],
    [["mage", [8, 3], [8, 6]], ["guard", "enemy_monk"]],
    [["guard", "+challenge", [9, 3]], ["mage", "enemy_guard", [8, 5]]],
    [["mage", [8, 2], [8, 4]], ["guard", "enemy_monk"]],
    [["guard", "enemy_monk"]],
  ] },
  { kit: "borrowed kick", formation: [[7, 8], [4, 8], [5, 8], [4, 9]], seed: 22, turns: [
    [["scout", "kick enemy_mage", [5, 4]], ["scout_horse", "enemy_mage", [6, 3]], ["fighter", "+walk", [5, 7]], ["mage", [4, 3], [4, 6]], ["guard", "+protect", [5, 6]]],
    [["scout", "enemy_fighter", [5, 2]], ["guard", "revive scout_horse", [6, 4]]],
    [["scout", "enemy_scout", [4, 1]], ["mage", [5, 0], [5, 4]], ["guard", "+challenge", [5, 2]], ["fighter", "revive scout_horse", [5, 3]]],
    [["scout", "enemy_fighter", [7, 0]], ["scout_horse", "enemy_fighter", [9, 0]], ["fighter", "+spin 8 1", [7, 2]], ["mage", "+storm enemy_monk", [3, 3]], ["guard", "+protect", [7, 1]]],
    [["scout", "+hide", [5, 0]]],
    [["scout", "enemy_guard", [3, 1]]],
    [["scout", "enemy_monk", [2, 2]]],
    [["scout", "enemy_monk", [2, 0]]],
    [["scout", "enemy_monk", [2, 2]]],
    [["fighter", "+spin 3 1", [5, 1]], ["guard", "+challenge", [4, 1]]],
    [["scout_horse", "enemy_monk", [5, 0]], ["fighter", "enemy_monk", [3, 0]]],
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
        const borrowed = kickRoute ? ["fleet", "kick"] : kit === "bear" ? ["thick_hide", "maul"] : ["rend", "pounce"];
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
