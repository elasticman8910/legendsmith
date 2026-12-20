import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Badge } from "../components/BattleIcon";
import { SkillPanel } from "../components/BattleSkills";
import { latestEvent } from "../components/latestEvent";
import { endPhase, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { castArea } from "../src/engine/core/area";
import { beginChannel, channelMarks } from "../src/engine/core/channel";
import { attackUnit, hitResult } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { previewSkill, useSkill } from "../src/engine/core/skills";
import { doubleTargets, feedbackSince, positionFeedback } from "../src/engine/scene/feedback";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById, skillsSchema } from "../src/translate/skillRegistry";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = () => prepareBattle("the-proving-ground")!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const bash = skillsById.get("guard_bash")!;
const mend = skillsById.get("mend")!;
function duel(dx = 0, dy = -1) {
  const s = selectUnit(base(), "guard");
  Object.assign(unit(s, "guard"), { column: 4, row: 5 });
  Object.assign(unit(s, "enemy_fighter"), { column: 4 + dx, row: 5 + dy });
  return s;
}

function panel(s: BattleState, actionId: string, target: string) {
  return renderToStaticMarkup(<SkillPanel state={s} user={unit(s, s.selectedUnitId!)} actionId={actionId}
    item={false} preview={previewSkill(s, actionId, target)} />);
}

test("only single-target damage can push one tile and the new effects cannot mix forms", () => {
  const accepts = (skill: unknown) => skillsSchema.safeParse({ schema_version: "1.8", skills: [skill] }).success;
  expect(accepts(bash)).toBe(true);
  expect(accepts(mend)).toBe(true);
  for (const bad of [
    { ...mend, push: 1 }, { ...bash, push: 2 }, { ...bash, area: { shape: "cross" } },
    ...[0, -1, 1.1].map(fraction => ({ ...bash, effect: { type: "damage", fraction } })),
    ...[{ amount: 1 }, { bonus: 2 }, { magic: true, power: 0 }].map(extra => ({
      ...bash, effect: { ...bash.effect, ...extra },
    })),
    { ...mend, effect: { ...mend.effect, amount: 4 } }, { ...mend, effect: { type: "heal", scale: "attack" } },
  ]) expect(accepts(bad)).toBe(false);
});

test.each([[16,6,10,5],[16,11,5,3],[16,20,4,2],[1,12,1,1]])(
  "fraction of Attack %i against Defense %i uses physical hit %i and rounds to %i",
  (attack, defense, ordinary, half) => {
    const s = duel();
    const guard = unit(s, "guard"), hit = unit(s, "enemy_fighter");
    guard.stats.attack = attack;
    guard.stats.speed = 20;
    Object.assign(guard, { exactSpeed: 20 });
    hit.stats.defense = defense;
    expect(hitResult(guard, hit).damage).toBe(ordinary);
    const result = useSkill(s, bash.id, hit.id);
    expect(result.log[0]).toMatchObject({ type: "attack", damage: half });
    expect(result.log[0]).not.toHaveProperty("secondDamage");
    expect(unit(result, hit.id).hp).toBe(hit.hp - half);
  },
);

test.each([[1,0],[-1,0],[0,1],[0,-1]])("push %i,%i changes only the target's HP and tile", (dx, dy) => {
  const s = duel(dx, dy);
  const hit = unit(s, "enemy_fighter");
  hit.cooldowns = { other: 0 };
  const original = structuredClone(s);
  const result = useSkill(s, bash.id, hit.id);
  expect(unit(result, hit.id)).toEqual({ ...hit, hp: 55, column: hit.column + dx, row: hit.row + dy });
  expect(unit(result, "guard")).toMatchObject({ hasAttacked: true, cooldowns: { guard_bash: 1 } });
  expect(s).toEqual(original);
  expect(panel(s, bash.id, hit.id)).toContain("Guard uses Shield Bash on Enemy Fighter");
  expect(panel(s, bash.id, hit.id)).toContain("5 damage, pushed back 1 square");
  expect(latestEvent(result)).toBe("Guard uses Shield Bash on Enemy Fighter: 5 damage, pushed back 1 square");
});

test.each(["edge", "standing", "downed"])("%s blocks the push without preventing damage", block => {
  const s = duel();
  const hit = unit(s, "enemy_fighter");
  if (block === "edge") {
    hit.column = 0;
    Object.assign(unit(s, "guard"), { column: 1, row: hit.row });
  } else {
    Object.assign(unit(s, "scout"), { column: 4, row: 3, downed: block === "downed", hp: block === "downed" ? 0 : 50 });
  }
  const result = useSkill(s, bash.id, hit.id);
  expect(unit(result, hit.id)).toEqual({ ...hit, hp: 55 });
  expect(panel(s, bash.id, hit.id)).toContain("5 damage, cannot be pushed");
  expect(latestEvent(result)).toBe("Guard uses Shield Bash on Enemy Fighter: 5 damage, cannot be pushed");
});

test("a fall prevents displacement and a nonlethal bash resolves exits only after displacement", () => {
  const s = duel();
  Object.assign(s, { rules: { ...s.rules, defeat_rule: "fainted" } });
  const hit = unit(s, "enemy_fighter");
  hit.hp = 5;
  expect(unit(useSkill(s, bash.id, hit.id), hit.id)).toMatchObject({ hp: 0, defeated: true, row: 4 });
  hit.hp = 10;
  s.exit_triggers = [{ target_id: hit.id, action: "flee_battle", condition: "hp_below_pct", threshold: 0.15 }];
  const result = useSkill(s, bash.id, hit.id);
  expect(unit(result, hit.id)).toMatchObject({ hp: 5, fled: true, row: 3 });
  expect(result.log.map(event => event.type)).toEqual(["attack", "fled"]);
});

test("a pushed caster keeps its channel and a spell following it goes off at the new position", () => {
  const s = duel();
  const hit = unit(s, "enemy_fighter");
  hit.skills = [skillsById.get("firestorm")!];
  const begun = beginChannel({ ...s, selectedUnitId: null, phase: "enemy" }, hit.id, "firestorm",
    { kind: "unit", unitId: hit.id });
  const ready = endPhase(begun);
  const result = useSkill(selectUnit(ready, "guard"), bash.id, hit.id);
  const moved = unit(result, hit.id);
  expect(moved.hp).toBe(52);
  expect(moved.channel).toEqual(unit(ready, hit.id).channel);
  expect(moved.cooldowns).toEqual(unit(ready, hit.id).cooldowns);
  expect(channelMarks(result)[0].centre).toEqual({ column: 4, row: 3 });
  const release = endPhase(result);
  expect(feedbackSince(result, release)).toMatchObject([
    { unit: { id: hit.id }, amount: -12 }, { unit: { id: "guard" }, amount: -12 },
  ]);
  expect(release.log.find(e => e.type === "cast")).toMatchObject({
    released: true, centre: { column: 4, row: 3 },
  });
});

function healer(id = "unit_acolyte") {
  const s = fieldLineup(base(), 4, ["unit_fighter", id, "unit_scout"]);
  unit(s, "scout").column = 6;
  unit(s, "fighter").column = 4;
  unit(s, "fighter").hp = 22;
  return selectUnit(s, id);
}

test.each([["unit_acolyte", 16], ["unit_acolyte_magic", 19]] as const)("Mend uses %s Magic and caps healing", (id, magic) => {
  const s = healer(id);
  const before = structuredClone(s);
  const result = useSkill(s, mend.id, "fighter");
  expect(unit(result, "fighter").hp).toBe(22 + magic);
  expect(result.log[0]).toMatchObject({ type: "heal", unitId: id, targetId: "fighter", healed: magic });
  expect(s).toEqual(before);
  unit(s, "fighter").hp = 58;
  const capped = useSkill(s, mend.id, "fighter");
  expect(unit(capped, "fighter").hp).toBe(60);
  expect(latestEvent(capped)).toContain("Heals 2 HP");
  expect(feedbackSince(s, capped)).toMatchObject([{ amount: 2 }]);
});

test("Mend names both units and the actual heal, and rejects invalid recipients", () => {
  const s = healer();
  const html = panel(s, mend.id, "fighter");
  for (const text of ["Acolyte casts Mend on Fighter", "Heals 16", "22 to 38 HP"]) expect(html).toContain(text);
  expect(latestEvent(useSkill(s, mend.id, "fighter"))).toBe("Acolyte casts Mend on Fighter · Heals 16 HP");
  unit(s, "unit_acolyte").hp = 1;
  Object.assign(unit(s, "enemy_guard"), { column: 5, row: 8, hp: 10 });
  unit(s, "fighter").row = 7;
  for (const id of ["unit_acolyte", "scout", "enemy_guard", "fighter"]) expect(useSkill(s, mend.id, id)).toBe(s);
  Object.assign(unit(s, "fighter"), { row: 9, hp: 0, downed: true });
  expect(useSkill(s, mend.id, "fighter")).toBe(s);
});

function enemyGuard() {
  const s = endPhase(base());
  unit(s, "enemy_fighter").hasActed = true;
  Object.assign(unit(s, "enemy_guard"), { column: 4, row: 3 });
  Object.assign(unit(s, "fighter"), { column: 4, row: 5 });
  Object.assign(unit(s, "enemy_mage"), { column: 5, row: 5 });
  return s;
}

test("the enemy Guard moves first then protects an adjacent caster with a ready, unblocked bash", () => {
  const s = enemyGuard();
  const result = nextEnemyAction(s);
  expect(result.log[0]).toMatchObject({ targetId: "fighter", pushed: true, damage: 5, skill: "Shield Bash" });
  expect(unit(result, "fighter").row).toBe(6);
});

test.each(["blocked", "distant", "down", "melee", "cooldown", "silenced"])("Guard attacks normally when %s", reason => {
  const s = enemyGuard();
  const guard = unit(s, "enemy_guard"), mage = unit(s, "enemy_mage");
  if (reason === "blocked") Object.assign(unit(s, "enemy_monk"), { column: 4, row: 6 });
  if (reason === "distant") mage.row = 4;
  if (reason === "down") mage.downed = true;
  if (reason === "melee") Object.assign(mage, { role: "melee" });
  if (reason === "cooldown") guard.cooldowns.guard_bash = 0;
  if (reason === "silenced") guard.silencePhases = 1;
  const result = nextEnemyAction(s);
  expect(result.log[0]).toMatchObject({ targetId: "fighter", damage: 10 });
  expect(result.log[0]).not.toHaveProperty("skill");
});

test("double markers and separate feedback agree with ordinary attacks only", () => {
  const s = selectUnit(base(), "scout");
  const scout = unit(s, "scout"), fighter = unit(s, "enemy_fighter");
  Object.assign(fighter, { column: 5, row: 8 });
  expect(doubleTargets(s, scout, [fighter, unit(s, "enemy_scout")])).toEqual([fighter]);
  expect(doubleTargets(s, unit(s, "guard"), [fighter])).toEqual([]);
  const mage = unit(s, "mage");
  mage.stats.speed = 20;
  Object.assign(mage, { exactSpeed: 20 });
  expect(doubleTargets(s, mage, [fighter])).toEqual([fighter]);
  const result = attackUnit(s, fighter.id);
  expect(feedbackSince(s, result)).toMatchObject([{ amount: -10, delay: 0 }, { amount: -10, delay: 250 }]);
  expect(feedbackSince(result, result)).toEqual([]);
  fighter.hp = 1;
  expect(doubleTargets(s, scout, [fighter])).toEqual([]);
});

test("the panel, Prepare and Latest badge uses the board class label including its suffix", () => {
  const unit = { name: "HP Guard", faction: "ally", rosterRef: "unit_guard_hp" };
  expect(renderToStaticMarkup(<Badge unit={unit} />)).toContain(">GUh<");
});

test("single hits, damage skills and every target of an instant area show their damage", () => {
  const s = duel();
  expect(feedbackSince(s, attackUnit(s, "enemy_fighter"))).toMatchObject([{ amount: -10 }]);
  expect(feedbackSince(s, useSkill(s, bash.id, "enemy_fighter"))).toMatchObject([{ amount: -5 }]);
  const start = selectUnit(base(), "mage");
  const cast = castArea(start, "mage", "flame_cross", { column: 5, row: 9 });
  expect(feedbackSince(start, cast).map(p => [p.unit.id, p.amount])).toEqual([
    ["guard", -16], ["scout", -16], ["mage", -16],
  ]);
});

test("both numbers fit on the board in crowded corners without overlapping", () => {
  const s = base();
  for (const column of [0, 9]) for (const row of [0, 1, 9]) {
    const target = unit(s, "fighter");
    Object.assign(target, { row, column });
    for (const crowded of [true, false]) {
      Object.assign(unit(s, "guard"), { column, row: crowded ? row - 1 : 5 });
      const positions = positionFeedback(s, [0, 250].map(delay => ({ unit: target, delay, amount: -10 })));
      for (const { x, y, rise } of positions) {
        expect(x - 57).toBeGreaterThanOrEqual(0);
        expect(x + 57).toBeLessThanOrEqual(1200);
        expect(y - rise).toBeGreaterThanOrEqual(40);
        expect(y + 40).toBeLessThanOrEqual(1200);
      }
      expect(Math.abs(positions[0].y - positions[1].y)).toBeGreaterThanOrEqual(60);
    }
  }
});
