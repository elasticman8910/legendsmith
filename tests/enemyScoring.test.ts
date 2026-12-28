import { openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { reachableTiles } from "../src/engine/core/movement";
import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, enemyFor, fieldLineup } from "../src/translate/standaloneParty";
import { skillsById } from "../src/translate/skillRegistry";
import { type BattleUnit, type BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { candidates } from "../src/engine/core/scoredTurn";
import { ailments, hpScore, positioning, protectedBy, role } from "../src/engine/core/enemyScore";
import { exposure } from "../src/engine/core/enemyExposure";
import { distance, hitResult } from "../src/engine/core/combat";

const base = prepareBattle("the-proving-ground")!.initialState!;
const team = defaultTicks(base);
const skill = (id: string) => skillsById.get(id)!;
const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
function piece(id: string, column: number, row: number, fields: Partial<BattleUnit> = {}): BattleUnit {
  const source = get(base, id);
  return { ...source, column, row, maxHp: 100, hp: 100, skills: [], ...fields };
}
const lab = (...units: BattleUnit[]): BattleState => ({ ...base, units, phase: "enemy", enemySeed: 1 });
const player = piece("fighter", 3, 4);
const foe = piece("enemy_fighter", 3, 3);
const channel: BattleUnit["channel"] = { skillId: "archmage_firestorm", started: 1, order: 1, remaining: 3,
  target: { kind: "area", centre: { column: 1, row: 1 } }, priorFacing: "up", priorMove: null };

test("score HP changes including overkill, overheal, costs, revival and lethal exposure", () => {
  expect(hpScore(player, { ...player, hp: 90 })).toBe(10);
  expect(hpScore({ ...player, hp: 5 }, { ...player, hp: -10 })).toBe(55);
  expect(hpScore(foe, { ...foe, hp: 80 })).toBe(-30);
  expect(hpScore(foe, { ...foe, hp: 80 }, 20)).toBe(-20);
  expect(hpScore(foe, { ...foe, hp: 0 })).toBe(-250);
  expect(hpScore({ ...foe, hp: 70 }, { ...foe, hp: 120 })).toBe(30);
  expect(hpScore({ ...foe, hp: 0, downed: true }, { ...foe, hp: 10 })).toBe(60);
  expect(exposure(30,100,10)).toBe(5);
  expect(exposure(30,100,30)).toBe(65);
  expect(exposure(30,100,90)).toBe(65);
});

test.each([
  ["silencePhases", 1, 15], ["pinned", true, 10], ["sunderedUntil","enemy",15],
  ["hexedUntil","enemy",15], ["chill",3,15], ["dazzled",2,10],
  ["blinded",true,10], ["bleed",2,10], ["challenged","guard",10],
] as const)("only new, unblocked %s counts", (field,value,score) => {
  const after = { ...player, [field]: value };
  expect(ailments(player, after)).toBeCloseTo(score);
  expect(ailments(after, after)).toBe(0);
});

test("interruption, a single new stack, and protection only on a threatened ally", () => {
  expect(ailments({ ...player, channel }, { ...player, silencePhases: 1 })).toBe(50);
  expect(ailments({ ...player, chill: 1 }, { ...player, chill: 2 })).toBe(5);
  expect(protectedBy(foe, { ...foe, fortifyBonus: 6 })).toBeTruthy();
  const guard = piece("enemy_guard", 3, 3, { skills: [skill("fortify")], hasMoved: true });
  for (const close of [true, false]) {
    const p = { ...player, row: close ? 4 : 9, pinned: true as const };
    const choices = Array.from(candidates(lab(guard, p), guard));
    const shield = choices.find(c => c.skill?.id === "fortify")!;
    const wait = choices.find(c => !c.damage && !c.skill)!;
    const prevented = close ? hitResult(p,guard,true).damage - hitResult(p,get(shield.result,guard.id),true).damage : 0;
    expect(shield.score - wait.score).toBeCloseTo(close ? 10 + prevented / 2 : 0);
  }
});

test("roles use the kit and relative durability, with every positional weight scaled by HP", () => {
  const front = { ...foe, row: 1, maxHp: 200 };
  const support = piece("enemy_guard", 2, 2, { skills: [skill("mend")] });
  const ranged = piece("enemy_mage", 4, 2);
  const weak = piece("enemy_scout", 3, 0, { maxHp: 10 });
  const units = [front, support, ranged, weak, player];
  expect(units.slice(0,4).map(u => role(u, units))).toEqual(["front","support","ranged","striker"]);
  expect(positioning(front, units)({column:3,row:2}, false)).toBeCloseTo(18);
  expect(positioning(front, units)({column:3,row:2}, true)).toBeCloseTo(16);
  expect(positioning(ranged, [ranged,foe,player])({column:3,row:2}, true)).toBe(8);
  expect(positioning(support, [support,{...foe,hp:5},player])({column:3,row:2}, true)).toBe(8);
  expect(positioning(weak, [weak,{...front,row:0},player])({column:3,row:3}, false)).toBeCloseTo(-.2);
  expect(positioning(weak, [weak,support,player])({column:3,row:3}, false)).toBeCloseTo(.3);
});

test("a kill beats a larger nonlethal hit and a double counts both blows", () => {
  const scout = piece("enemy_scout", 3,3,{hasMoved:true,exactSpeed:30});
  const low = {...player,hp:5};
  const other = piece("mage", 4,3);
  const s = lab(scout,low,other);
  const options = Array.from(candidates(s,scout));
  expect(options.some(c => c.result.log.some(e => e.type === "attack" && e.secondDamage &&
    c.damage === e.damage + e.secondDamage))).toBe(true);
  expect(get(nextEnemyAction(s),low.id).hp).toBe(0);
});

test("friendly fire discourages a cross that can only hit one enemy alongside allies", () => {
  const mage = piece("enemy_mage", 3, 3, {hasMoved:true,skills:[skill("flame_cross")]});
  const s = lab(mage, player, ...[[2,4],[4,4],[3,5]].map(([x,y],i) => ({...foe,id:"friend"+i,column:x,row:y})));
  const result = nextEnemyAction(s);
  expect(result.log[0].type).toBe("attack");
  expect(get(result,player.id).hp).toBeLessThan(100);
});

test("a ranged attacker stays at range outside lethal melee reach", () => {
  const mage = piece("enemy_mage", 3,3,{hp:1});
  const end = nextEnemyAction(lab(mage,{...player,pinned:true}));
  expect(distance(get(end,mage.id),player)).toBe(2);
  expect(get(end,player.id).hp).toBeLessThan(100);
});

test("a silencing shot interrupts a caster, but silence permits only the ordinary weapon", () => {
  const user = {...foe,skills:[skill("silencing_shot")],hasMoved:true};
  const mage = piece("mage", 4,3,{channel,skills:[skill("archmage_firestorm")]});
  const end = nextEnemyAction(lab(user,player,mage));
  expect(get(end,"mage").silencePhases).toBeTruthy();
  expect(get(end,"mage").channel).toBeUndefined();
  const silent = {...user,silencePhases:1};
  const choices = Array.from(candidates(lab(silent,player),silent));
  expect(choices.some(c => c.skill)).toBe(false);
  expect(choices.some(c => c.damage)).toBe(true);
});

test("hidden units cannot be aimed at, and Challenge excludes other targets", () => {
  const other = piece("scout",4,3);
  const user = {...foe,hasMoved:true,challenged:other.id};
  const s = lab(user, player, other);
  expect(get(nextEnemyAction(s),player.id).hp).toBe(100);
  const hidden = {...other,stealth:{hidden:true,bonus:.5}};
  expect(Array.from(candidates(lab(user,player,hidden),user)).some(c => c.damage)).toBe(false);
});

test("Mend restores the greatest missing HP and the healer stays behind the line", () => {
  const healer = piece("enemy_mage", 3,1,{skills:[skill("mend")]});
  const patient = {...foe, hp:2};
  const other = piece("enemy_guard", 4,2,{hp:98});
  const target = {...player,row:8};
  const result = nextEnemyAction(lab(healer,patient,other,target));
  expect(get(result,foe.id).hp).toBeGreaterThan(2);
  expect(distance(get(result,healer.id),target)).toBeGreaterThan(distance(patient,target));
});

test("a striker without a hit stays within two squares of the front", () => {
  const scout = piece("enemy_scout", 3,1,{maxHp:40,hp:40});
  const result = nextEnemyAction(lab(scout,{ ...foe,row:2 },{...player,row:9}));
  expect(get(result,scout.id).row).toBeLessThanOrEqual(4);
});

test("seeded ties replay after JSON save and restore, and alternate seeds vary", () => {
  const user = { ...foe,hasMoved:true };
  const s = lab(user,player,{...player,id:"other",column:4,row:3});
  const replay = nextEnemyAction(s);
  expect(nextEnemyAction(JSON.parse(JSON.stringify(s)))).toEqual(replay);
  expect(replay.enemyDraws).toBe(1);
  expect(nextEnemyAction({...s,enemySeed:4}).log).not.toEqual(replay.log);
});

test("priority is the legacy default. Only player units receive advanced steps", () => {
  expect(prepareBattle("bandit-ambush")!.initialState!.rules.enemy_ai).toBeUndefined();
  expect(base.rules.enemy_ai).toBe("scored");
  const s = fieldLineup(base,4,team,20,{},team,{},enemyFor(base,20));
  expect(get(s,"mage").skills.map(k=>k.id)).toContain("hex");
  const advanced = ["executioner","whirlwind","vanish","blink_strike","composure","bull_rush",
    "hex","focus","stalwart","challenge","blessing","prayer"];
  for (const u of s.units.filter(u => u.faction === "enemy")) {
    expect(u.skills.filter(skill => advanced.includes(skill.id))).toEqual([]);
  }
});

test("projected countdown HP changes score at 60%, waiting scores zero here", () => {
  const mage = piece("enemy_mage",3,1,{skills:[skill("archmage_firestorm")],hasMoved:true});
  const s = lab(mage,{...player,pinned:true});
  const options = Array.from(candidates(s,mage));
  expect(options.find(c => !c.skill)!.score).toBe(0);
  const channelled = options.find(c => c.result.units[0].channel?.target.kind === "unit" &&
    c.result.units[0].channel.target.unitId === player.id)!;
  expect(channelled.damage).toBeGreaterThan(0);
  expect(channelled.score).toBeCloseTo(.6 * channelled.damage);
  expect(channelled.result.units[1].hp).toBe(100);
});

test("both orders are possible, and a one-option turn needs no draw", () => {
  const s = lab(foe,player);
  const options = Array.from(candidates(s,foe));
  expect(options.some(c => c.steps > 0 && c.damage && distance(get(c.result,foe.id),player)>1)).toBe(true);
  expect(options.some(c => c.steps > 0 && c.damage && distance(get(c.result,foe.id),player)===1)).toBe(true);
  const only = nextEnemyAction(lab({...foe, pinned:true, blinded:true},player));
  expect(only.enemyDraws).toBe(s.enemyDraws);
  expect(only.units[0].hasActed).toBe(true);
});

function phase(level: number, chosen?: string[]) {
  const enemy = enemyFor(base,level);
  if (chosen) enemy.chosen = chosen;
  const s = fieldLineup(base,4,team,level,{},team,{},enemy);
  let battle: BattleState = { ...s, enemySeed:22, phase:"enemy" };
  const start = performance.now();
  for (let i=0; i<enemy.chosen.length; i++) {
    const next = nextEnemyAction(battle);
    expect(next).not.toBe(battle);
    battle = next;
  }
  const elapsed = performance.now()-start;
  expect(nextEnemyAction(battle)).toBe(battle);
  return elapsed;
}

test("level 40 opening phase budget for the five default opponents", () => {
  const ms = phase(40);
  console.info("Scored enemy phase", ms.toFixed(1), "ms");
  expect(ms).toBeLessThan(750);
});

test.each(Array.from({length:40}, (_, i) => i+1))("scored enemy phase at level %i", level => {
  phase(level);
  phase(level, ["unit_fighter","unit_guard","unit_acolyte"]);
  phase(level, ["unit_guard_hp","unit_scout_attack","unit_class_mage","unit_monk_defense"]);
});

test("all legal destinations are enumerated and the chooser respects the available actions", () => {
  const unit = piece("enemy_mage",3,3,{skills:[skill("flame_cross")],cooldowns:{flame_cross:0},dazzled:1});
  const s = lab(unit, {...player,row:5});
  const options = Array.from(candidates(s,unit));
  const ends = new Set(options.map(c => {
    const u = get(c.result,unit.id);
    return [u.column,u.row].join();
  }));
  const expected = [unit,...reachableTiles(s,unit.id)].map(u => [u.column,u.row].join());
  expect(ends).toEqual(new Set(expected));
  expect(options.some(c => c.skill)).toBe(false);
  expect(options.filter(c => !c.steps).every(c => !c.damage)).toBe(true);
  const pinned = {...unit,pinned:true as const};
  expect(Array.from(candidates(lab(pinned,player),pinned)).every(c => !c.steps)).toBe(true);
});

test("a rubble blocker and a Challenge constrain aims before scoring", () => {
  const caster = piece("enemy_mage",3,3,{skills:[skill("flame_cross")],hasMoved:true,challenged:player.id});
  const s = lab(caster,{...player,row:5},piece("scout",5,3));
  s.rubble = [{column:3,row:4,ownerId:"fighter",stacks:1}];
  const options = Array.from(candidates(s,caster));
  expect(options.filter(c => !c.skill).some(c => c.damage)).toBe(false);
  expect(options.some(c => c.skill)).toBe(true);
  expect(options.filter(c => c.skill).every(c => get(c.result,player.id).hp<100)).toBe(true);
});

test("setup values favour useful preparations on a quiet turn", () => {
  for (const [id, value] of [["stealth",.5],["recovery",.25]] as const) {
    const unit = {...foe,hasMoved:true,skills:[skill(id)]};
    const s = { ...lab(unit,{...player,row:9}), formedUp: true };
    const action = Array.from(candidates(s,unit)).find(c => c.skill);
    expect(action?.score).toBe(value);
  }
});

test("a retry starts at draw zero with the same seed, and the cursor survives a saved mid-phase board", () => {
  const initial = { ...base, enemySeed: 0xfedcba98 };
  const start = startBattle(initial,openFormation(initial))!;
  const retry = startBattle(initial,retryBattle(start).formation!)!;
  const first = nextEnemyAction({ ...start, phase:"enemy" });
  expect(first.enemyDraws).toBeGreaterThan(0);
  expect(nextEnemyAction({ ...retry, phase:"enemy" })).toEqual(first);
  const restored = JSON.parse(JSON.stringify(first));
  expect(JSON.stringify(nextEnemyAction(restored))).toBe(JSON.stringify(nextEnemyAction(first)));
});
