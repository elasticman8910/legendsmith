import { expect, test } from "vitest";
import { skillsById } from "../src/translate/skillRegistry";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, enemyFor, fieldLineup } from "../src/translate/standaloneParty";
import { endPhase, isInBattle, type BattleState, type BattleUnit } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { atEdge, engagement, finishEngagement, formationLine } from "../src/engine/core/engagement";
import { threats } from "../src/engine/core/enemyExposure";
import { possibleMoves } from "../src/engine/core/movement";
import { castText } from "../src/translate/battleWords";
import { releasePreview } from "../src/engine/core/channel";
import { candidates, committedPlans } from "../src/engine/core/scoredTurn";

const base = prepareBattle("the-proving-ground")!.initialState!;
const team = defaultTicks(base);
const starter = ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage", "unit_monk", "unit_acolyte"];
const [fighter, guard, scout, mage, monk, acolyte] = starter;
const lineups = [
  ...starter.map(id => [id]), [fighter, guard, scout, mage, monk], [fighter, guard, acolyte],
  [guard, acolyte], [monk, acolyte, guard], [fighter, scout, mage], [acolyte, acolyte, monk],
];

function checkSkillLog(before: BattleState, after: BattleState) {
  for (const event of after.log.slice(before.log.length)) {
    if (event.type === "channel_began") {
      const caster = after.units.find(u => u.id === event.casterId)!;
      expect(releasePreview(after, caster)?.hits.length, event.skill).toBeGreaterThan(0);
    }
    if (event.type === "heal") expect(event.healed).toBeGreaterThan(0);
    if (event.type !== "cast" || event.hits.length) continue;
    const unit = before.units.find(u => u.id === event.casterId)!;
    const end = after.units.find(u => u.id === unit.id)!;
    const { gap } = formationLine(before);
    const walks = [before, ...possibleMoves(before, unit)];
    const best = Math.min(...walks.map(s => gap(s.units.find(u => u.id === unit.id)!)));
    if (["Bull Rush", "Whirlwind"].includes(event.skill) && gap(end) < best) continue;
    expect(castText(unit.id, event.skill, event.hits.length)).not.toMatch(/hits no one/i);
  }
}

function idle(level: number, chosen: string[], enemySeed: number) {
  const config = { ...enemyFor(base, level), chosen };
  const initial = fieldLineup(base, 4, team, level, {}, team, {}, config);
  // The picker normally has one copy per roster ID. Give the two identical
  // Acolytes distinct board IDs and the same centred placement as any trio.
  if (chosen[0] === chosen[1]) {
    const pair = initial.units.filter(u => u.faction === "enemy" && u.rosterRef === acolyte);
    pair[0].column = pair[1].column - 1;
    pair[1].id += "_second";
  }
  let s = { ...initial, enemySeed } as BattleState;
  const engaged = new Set<string>();
  let firstDamage = 0, lineReady = 0, quiet = 0, longestGap = 0;
  for (let i = 1; i <= 60 && !s.outcome; i++) {
    if (s.phase === "ally") s = endPhase(s);
    const before = s;
    for (let j = 0; j < chosen.length && !s.outcome; j++) {
      const start = s;
      s = nextEnemyAction(s);
      checkSkillLog(start, s);
      if (i > 3) continue;
      const { gap } = formationLine(s);
      for (const unit of s.units) {
        if (unit.faction === "enemy" && unit.hasActed && !start.units.find(u => u.id === unit.id)?.hasActed &&
            isInBattle(unit) && gap(unit) === 1) engaged.add(unit.id);
      }
      const hurt = (h: { targetId: string; damage: number }) =>
        h.damage > 0 && s.units.some(u => u.id === h.targetId && u.faction === "ally");
      for (const e of s.log.slice(start.log.length)) {
        if (e.type === "attack" && hurt(e)) engaged.add(e.attackerId);
        if (e.type === "cast" && e.hits.some(hurt)) engaged.add(e.casterId);
      }
    }
    const hit = before.units.some(u => u.faction === "ally" && u.hp > s.units.find(v => v.id === u.id)!.hp);
    if (hit && !firstDamage) firstDamage = i;
    quiet = hit ? 0 : quiet + 1;
    longestGap = Math.max(longestGap, quiet);
    const after = endPhase(s);
    if (!lineReady && after.formedUp) {
      const { leaders, gap, line } = formationLine(s);
      const incoming = threats();
      if (leaders.some(u => atEdge(s, u, incoming) || incoming(s, u) > 0) &&
          s.units.every(u => u.faction !== "enemy" || !isInBattle(u) || gap(u) >= line)) lineReady = i;
    }
    s = after;
  }
  if (chosen.length === 5 && level >= 20) {
    expect(engaged).toContain("enemy_fighter");
    expect(engaged).toContain("enemy_monk");
  }
  expect(lineReady).toBeGreaterThan(0);
  expect(lineReady).toBeLessThanOrEqual(3);
  expect(firstDamage).toBeGreaterThan(0);
  expect(firstDamage).toBeLessThanOrEqual(5);
  expect.soft(longestGap).toBeLessThan(3);
  expect(s.outcome).toBe("defeat");
  expect(s.turn).toBeLessThanOrEqual(60);
}

for (const lineup of lineups) {
  for (const level of [1, 10, 20, 40]) {
    test.each([1, 2, 3, 22])(lineup.join(" + ") + " at " + level + ", seed %i",
      seed => idle(level, lineup, seed), 30000);
  }
}

function setup(...units: BattleUnit[]): BattleState {
  return { ...base, phase: "enemy", enemySeed: 1, units };
}
function piece(id: string, column: number, row: number): BattleUnit {
  return { ...base.units.find(u => u.id === id)!, column, row, maxHp: 100, hp: 100 };
}
const point = piece("enemy_fighter", 3, 0);
const player = piece("fighter", 3, 9);
const party = setup(point, piece("enemy_guard", 4, 0), piece("enemy_mage", 5, 0), player);

test("an edge is safe with an orthogonal neighbour exposed to a real attack", () => {
  for (const row of [2, 3, 4, 5]) {
    const u = { ...point, row };
    const state = setup(u, player);
    expect(!!threats()(state, u)).toBe(row >= 4);
    expect(atEdge(state, u)).toBe(row === 3);
  }
});

test("front takes the edge bonus and the support and ranged units do not pass it", () => {
  const edge = Array.from(candidates(party, point)).find(c => c.result.units[0].row === 3)!;
  const formed = Array.from(candidates({ ...party, formedUp: true }, point)).find(c => c.result.units[0].row === 3)!;
  expect(edge.score - formed.score).toBeCloseTo(5);
  const s = nextEnemyAction(nextEnemyAction(nextEnemyAction(party)));
  const { leaders, line, gap } = formationLine(s);
  expect(atEdge(s, leaders[0])).toBe(true);
  expect(s.units.slice(1, 3).every(u => gap(u) >= line)).toBe(true);
});

test("walking doesn't bank quiet turns, contact sets the flag, separation clears it", () => {
  const slow = { ...point, stats: { ...point.stats, move: 2 } };
  const walk = endPhase(nextEnemyAction(setup(slow, player)));
  expect(walk).toMatchObject({ formedUp: false, quietPhases: 0 });
  const formed = endPhase(nextEnemyAction(endPhase(walk)));
  expect(formed).toMatchObject({ formedUp: true, quietPhases: 1 });
  const restored = JSON.parse(JSON.stringify(formed));
  expect(nextEnemyAction(endPhase(restored))).toEqual(nextEnemyAction(endPhase(formed)));
  const separated = { ...setup(slow, player), formedUp: true, quietPhases: 1 };
  expect(endPhase(nextEnemyAction(separated))).toMatchObject({ formedUp: false, quietPhases: 0 });
});

test("a formed unit holds ground after a hit and takes a reachable attack when closing", () => {
  const guard = { ...piece("enemy_guard", 3, 4), hp: 1, skills: [] };
  const state = { ...setup(guard, player), formedUp: true, quietPhases: 0 };
  const { gap } = formationLine(state);
  expect(nextEnemyAction(state).units[1].hp).toBe(player.hp);
  expect(gap(nextEnemyAction(state).units[0])).toBeLessThanOrEqual(gap(guard));
  const closer = { ...guard, row: 5 };
  expect(nextEnemyAction({ ...state, units: [closer, player] }).units[1].hp).toBeLessThan(player.hp);
});

test("one quiet phase forces progress even when the first step would be dangerous", () => {
  const unit = { ...point, hp: 1, row: 3, skills: [] };
  const s = { ...setup(unit, player), formedUp: true, quietPhases: 1 };
  const selected = nextEnemyAction(s);
  const { gap } = formationLine(s);
  expect(gap(selected.units[0])).toBeLessThan(gap(unit));
  expect(threats()(selected, selected.units[0])).toBeGreaterThan(0);
});

test("a fully committed enemy counts a projected countdown hit as an attack", () => {
  const mage = { ...piece("enemy_mage", 3, 7), skills: [skillsById.get("archmage_firestorm")!] };
  const s = { ...setup(mage, player), formedUp: true, quietPhases: 2 };
  const plans = committedPlans(s, mage, Array.from(candidates(s, mage)));
  expect(plans.some(c => c.skill?.channel && c.damage > 0)).toBe(true);
  expect(plans.some(c => !c.skill && c.damage > 0)).toBe(true);
  expect(plans.every(c => c.damage > 0)).toBe(true);
});

test("the retreat restriction covers the front and strikers, with a healer exception below half HP", () => {
  const healer = { ...piece("enemy_mage", 6, 6), skills: [skillsById.get("mend")!] };
  const front = { ...point, row: 8, skills: [] };
  const tank = { ...piece("enemy_monk", 7, 7), maxHp: 500, hp: 500 };
  const retreat = (unit: BattleUnit, ...friends: BattleUnit[]) => {
    const s = { ...setup(unit, player, ...friends), formedUp: true, quietPhases: 0 };
    const choices = committedPlans(s, unit, Array.from(candidates(s, unit)));
    return choices.filter(c => c.result.units[0].row < unit.row);
  };
  expect(retreat(front).some(c => c.damage > 0)).toBe(true);
  expect(retreat(front).some(c => !c.damage)).toBe(false);
  const wounded = { ...front, hp: 49 };
  expect(retreat(wounded, tank, { ...healer, hp: 0, downed: true }).some(c => !c.damage)).toBe(false);
  expect(retreat(wounded, healer).some(c => !c.damage)).toBe(true);
  expect(retreat({ ...front, hp: 50 }, healer).some(c => !c.damage)).toBe(false);
  expect(retreat({ ...front, skills: healer.skills }).some(c => !c.damage)).toBe(true);
  expect(retreat({ ...front, stats: { ...front.stats, range: 2 } }).some(c => !c.damage)).toBe(true);
});

test("a support can commit by healing or reviving another unit and stepping away", () => {
  for (const effect of ["heal", "revive"]) {
    const skill = skillsById.get(effect === "heal" ? "mend" : "field_dressing")!;
    const support = { ...point, row: 8, skills: [skill] };
    const friend = { ...piece("enemy_guard", 4, 8), hp: effect === "heal" ? 10 : 0, downed: effect === "revive" };
    const s = { ...setup(support, friend, player), formedUp: true, quietPhases: 2 };
    const choices = committedPlans(s, support, Array.from(candidates(s, support)));
    expect(choices.some(c => c.result.units[1].hp > friend.hp && c.result.units[0].row < support.row)).toBe(true);
  }
});

test("a blocked formation counts as ready and an actual hit resets the quiet count", () => {
  const blocked = setup({ ...point, pinned: true }, player);
  expect(endPhase(nextEnemyAction(blocked))).toMatchObject({ formedUp: true, quietPhases: 1 });
  const near = setup({ ...point, row: 8 }, player);
  const struck = nextEnemyAction({ ...near, formedUp: true, quietPhases: 2 });
  expect(struck.units[1].hp).toBeLessThan(player.hp);
  expect(endPhase(struck).quietPhases).toBe(0);
});

test("only enemy damage to a player in the current phase breaks the quiet streak", () => {
  const s = { ...setup(point, player), formedUp: true, quietPhases: 1, enemyPhaseStart: 1 };
  const attack = {
    type: "attack" as const, turn: 1, attackerId: point.id, targetId: player.id,
    damage: 5, targetHpAfter: 95, defeated: false,
  };
  const log = [
    attack, // Prior phase
    { ...attack, attackerId: player.id },
    { ...attack, targetId: point.id },
    { ...attack, damage: 0 },
  ];
  expect(finishEngagement({ ...s, log }).quietPhases).toBe(2);
  const release = {
    type: "cast" as const, released: true as const, skill: "Firestorm", casterId: point.id, turn: 2,
    followUps: 0, origin: point, centre: player, tiles: [player], hits: [attack],
  };
  expect(finishEngagement({ ...s, log: [...log, release] }).quietPhases).toBe(0);
});

test.each([[0,1,1], [1,.5,3], [2,0,6], [5,0,6]])("engagement after %i quiet phases", (quiet, factor, advance) => {
  expect(engagement(quiet)).toEqual({ caution: factor, setup: factor, advance, lead: !quiet });
});

test.each([[0,1,1], [1,.5,3], [2,0,6]])("quiet phase %i scales real plans including lethal risk", (quietPhases, factor, advance) => {
  const unit = { ...point, hp: 1, skills: [] };
  const s = { ...setup(unit, player), formedUp: true, quietPhases };
  const advanceFour = Array.from(candidates(s, unit)).find(c => c.result.units[0].row === 4)!;
  expect(advanceFour.score).toBeCloseTo(4 * (2 + advance) - factor * (50 + .5));
  const inRange = { ...unit, row: 6 };
  const swing = Array.from(candidates(setupAt(inRange), inRange)).find(c =>
    c.damage > 0 && c.result.units[0].row === 8)!;
  expect(swing.score - swing.damage).toBeCloseTo(2 * (2 + (quietPhases ? advance : 0)) - factor * (50 + .5));
  const guard = { ...piece("enemy_guard", 3, 8), skills: [skillsById.get("fortify")!], hasMoved: true };
  const guardState = setupAt(guard);
  const fortify = Array.from(candidates(guardState, guard)).find(c => c.skill?.id === "fortify")!;
  const incoming = threats()(fortify.result, fortify.result.units[0]);
  expect(fortify.score).toBeCloseTo(factor * (10 - incoming / 2));
  const monk = { ...piece("enemy_monk", 3, 1), skills: [skillsById.get("recovery")!], hasMoved: true };
  const recovery = Array.from(candidates(setupAt(monk), monk)).find(c => c.skill?.id === "recovery")!;
  expect(recovery.score).toBeCloseTo(.25 * factor);

  function setupAt(actor: BattleUnit) {
    return { ...setup(actor, player), formedUp: true, quietPhases };
  }
});
