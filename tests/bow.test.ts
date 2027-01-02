import { expect, test, vi } from "vitest";
import { previewArea } from "../src/engine/core/area";
import { endPhase, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { steadyAim } from "../src/engine/core/aim";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { role } from "../src/engine/core/enemyScore";
import { distance, effectiveDefense } from "../src/engine/core/impact";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { dismount } from "../src/engine/core/riding";
import { previewSkill, useSkill } from "../src/engine/core/skills";
import { activeEffects } from "../src/engine/core/status";
import { effectCount } from "../src/engine/core/hybridStrikes";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { changedWeapons, classWeapons, promotionsFor, weaponPath, weaponsFor } from "../src/translate/promotions";
import { enemyFor, fieldLineup } from "../src/translate/standaloneParty";
import { fixedUnit } from "../src/translate/fixedBattle";
import { at, get, skill } from "./lightningSetup";
import { ranger } from "./rangerSetup";

const base = prepareBattle("the-proving-ground")!.initialState!;

// Default first, with equipped Move (mounted for Outriders).
const gear: Record<string, Record<string, string>> = {
  unit_fighter: { base:"sword4 bow3", Slayer:"axe4 sword4 lance4", Knight:"sword4", Battlemage:"sword4 staff3", Templar:"sword4 staff3", Berserker:"sword4", Ranger:"bow3" },
  unit_scout: { base:"daggers5 bow3", Assassin:"daggers5", Trickster:"daggers5 staff3", Chronomancer:"staff4", Ranger:"bow3", Outrider:"sword5 lance5", Beastmaster:"daggers5 bow3" },
  unit_guard: { base:"sword3", Guardian:"sword3", Knight:"sword3", Sentinel:"sword3", Paladin:"sword3", Runeknight:"sword3 staff2", Outrider:"sword5 lance5" },
  unit_class_mage: { base:"staff3", Archmage:"staff3", Runeknight:"staff2 sword3", Battlemage:"staff3 sword4", Trickster:"staff3 daggers5", Sage:"staff3", Summoner:"staff3" },
  unit_acolyte: { base:"staff3", Priest:"staff3", Paladin:"staff3", Sage:"staff3", Templar:"staff3 sword4", Warden:"staff3", Chronomancer:"staff4" },
  unit_monk: { base:"fists3", Juggernaut:"fists3", Sentinel:"fists4", Summoner:"fists4", Berserker:"fists4", Warden:"fists4", Beastmaster:"fists4" },
};

for (const [id, classes] of Object.entries(gear)) {
  for (const [name, list] of Object.entries(classes)) {
    test(id + " " + name + " loadouts and Move on both sides", () => {
      const rule = promotionsFor(id).find(p => p.name === name);
      const promoted = rule ? [rule.key] : [];
      expect(!!rule).toBe(name !== "base");
      const options = list.split(" ");
      expect(classWeapons(id, rule)).toEqual(options.map(v => v.slice(0,-1)));
      for (const [index, entry] of options.entries()) {
        const weapon = entry.slice(0,-1);
        const weapons = index ? { [id]: weapon } : {};
        const level = rule ? 20 : 1;
        const foe = enemyFor(base, level, { enemy: { chosen:[id], promotions:promoted, weapons } });
        const s = fieldLineup(base, 4, [id], level, foe.focus, promoted, weapons, foe);
        for (const u of s.units.slice(0,2)) {
          expect(u.weapon?.id).toBe(weapon);
          expect(u.stats.move).toBe(Number(entry.at(-1)));
          if (weapon === "bow") expect(role(u, s.units)).toBe("ranged");
          if (name === "Outrider") {
            expect(u.equipment).toContain("shield");
            expect(get(dismount({ ...s, phase:u.faction === "ally" ? "ally" : "enemy", selectedUnitId:u.id }),u.id).stats.move).toBe(4);
          }
        }
      }
    });
  }
}

test.each(["unit_scout", "unit_scout_attack", "unit_fighter", "unit_fighter_speed"])("%s keeps compatible weapons and saves a starting bow", id => {
  const bow = { [id]: "bow" };
  const to = [id + ":ranger"];
  expect(changedWeapons([], to, bow)).toEqual(bow);
  expect(changedWeapons(to, [], bow)).toEqual(bow);
  expect(changedWeapons(to, [id], bow)[id]).toBe(id.startsWith("unit_fighter") ? "axe" : "daggers");
  expect(weaponsFor({ weapons:{ [id]:"daggers" } }, to)).toEqual(bow);
  expect(weaponsFor({}, to)).toEqual(bow);
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_:string, value:string) => raw=value, getItem: () => raw });
  try {
    const enemy = enemyFor(base, 1, { enemy:{ chosen:[id], weapons:bow } });
    saveStandaloneLineup("the-proving-ground", [id], 1, {}, [], bow, enemy);
    const saved = loadStandaloneLineup("the-proving-ground");
    expect(weaponsFor(saved, [])).toEqual(bow);
    expect(enemyFor(base, 1, saved).weapons[id]).toBe("bow");
  } finally { vi.unstubAllGlobals(); }
});

test("a fixed slot can give a bow to either starter but never an Assassin", () => {
  const slot = { id:"archer", name:"Archer", faction:"enemy", roster_ref:"unit_scout", weapon:"bow", promotion:"unit_scout:ranger" };
  expect(fixedUnit.safeParse(slot).success).toBe(true);
  expect(fixedUnit.safeParse({ ...slot, roster_ref:"unit_fighter", promotion:"unit_fighter:ranger" }).success).toBe(true);
  expect(fixedUnit.safeParse({ ...slot, promotion:undefined }).success).toBe(true);
  expect(weaponPath(slot.roster_ref, slot.weapon)?.key).toBe("unit_scout:ranger");
  expect(fixedUnit.safeParse({ ...slot, promotion:"unit_scout:assassin" }).error?.message).toContain("cannot equip bow");
  expect(fixedUnit.safeParse({ ...slot, promotion:undefined, weapon:"axe" }).error?.message).toContain("cannot equip axe");
});

test("both starting enemies shoot at range in a seeded replay", () => {
  const chosen = ["unit_fighter","unit_scout"];
  const enemy = enemyFor(base, 1, { enemy:{ chosen, weapons:{ unit_fighter:"bow", unit_scout:"bow" } } });
  let s = fieldLineup(base, 4, ["unit_monk","unit_guard"], 1, {}, [], {}, enemy);
  s.phase = "enemy";
  s.enemySeed = 22;
  s.units.forEach((u,i) => Object.assign(u, at(i%2 ? 8 : 1, i < 2 ? 7 : 3)));
  for (const u of s.units.slice(2)) {
    const start = s.log.length;
    s = nextEnemyAction(s);
    const shot = s.log.slice(start).find(e => e.type === "attack" && e.attackerId === u.id);
    if (shot?.type !== "attack") throw Error(JSON.stringify(s.log));
    expect(distance(get(s,u.id),get(s,shot.targetId))).toBeGreaterThan(1);
  }
});

const round = (s: BattleState) => selectUnit(endPhase(endPhase(s)), "scout");

test("Steady Aim builds, caps, resets on an idle turn and adds to Stealth", () => {
  const { s, user, foe } = ranger();
  user.stealth = { hidden:false, bonus:0.5 };
  foe.maxHp = foe.hp = 2000;
  let state = s;
  for (const [i,bonus] of [0.25,0.5,0.75,0.75].entries()) {
    const hit = Math.round(36*(1+bonus+(i ? 0 : 0.5)));
    expect(previewAttack(state,user.id,foe.id)).toMatchObject({ steady:bonus, damage:hit, secondDamage:hit });
    state = round(attackUnit(state,foe.id));
  }
  expect(steadyAim(get(round(state),user.id))).toBe(0.25);
});

test("a voluntary move breaks aim even after a shot, Undo restores it", () => {
  const { s, user, foe } = ranger();
  user.aimBonus = 0.5;
  const moved = moveUnit(s,3,5);
  expect(previewAttack(moved,user.id,foe.id)).toMatchObject({ steady:0, damage:36 });
  expect(steadyAim(get(undoMove(moved),user.id))).toBe(0.5);
  for (const state of [moveUnit(attackUnit(s,foe.id),3,5),attackUnit(moved,foe.id)]) {
    expect(get(state,user.id).hasMoved).toBe(true);
    expect(steadyAim(get(round(state),user.id))).toBe(0.25);
  }
});

test("a push is not a voluntary move", () => {
  const { s, user, foe } = ranger();
  user.aimBonus = 0.5;
  foe.skills = [skill("guard_bash")];
  const pushed = useSkill({ ...s, phase:"enemy", selectedUnitId:foe.id }, "guard_bash", user.id);
  expect(get(pushed,user.id).column).toBe(3);
  expect(steadyAim(get(pushed,user.id))).toBe(0.5);
});

test("casting counts once, the charge keeps its cast bonus and waiting preserves the chain", () => {
  const { user, cast, land } = ranger();
  const pending = cast().result;
  pending.units = pending.units.filter(u => u.faction === "ally" || u.id === "enemy_fighter");
  const next = round(pending);
  expect(get(next,user.id).aimBonus).toBe(0.5);
  expect(land(next).hits[0].strikes).toEqual([54,54]);
  expect(steadyAim(get(round(next),user.id))).toBe(0.5);
});

test.each([false,true])("Piercing Shot cuts before each hit, double %s", double => {
  const { s,user,foe,ally } = ranger();
  Object.assign(user,{ exactSpeed: double ? 20 : 10 });
  foe.stats.defense = 20;
  const shot = previewSkill(s,"piercing_shot",foe.id)!;
  expect(shot.damage).toBe(44);
  expect("secondDamage" in shot ? shot.secondDamage : undefined).toBe(double ? 50 : undefined);
  const victim = get(shot.result,foe.id);
  expect(victim.hp).toBe(300-44-(double ? 50 : 0));
  expect(effectCount(victim,3)).toBe(1);
  expect(activeEffects(victim,"harmful").map(e => e.name)).toContain("Pierced " + (double ? 50 : 25) + "%");
  Object.assign(get(shot.result,ally.id),at(6));
  expect(previewAttack(shot.result,ally.id,foe.id)?.damage).toBe(double ? 40 : 35);
  const enemyTurn = endPhase(shot.result);
  expect(get(enemyTurn,foe.id).pierced).toBeTruthy();
  expect(get(endPhase(enemyTurn),foe.id).pierced).toBeUndefined();
});

test("Pierced respects wards, bonuses and Sunder and is cleansable", () => {
  const { s,user,foe } = ranger();
  foe.stats.defense = 16;
  foe.fortifyBonus = 4;
  foe.ward = true;
  const cast = () => useSkill(s,"piercing_shot",foe.id);
  const blocked = get(cast(),foe.id);
  expect(blocked.hp).toBe(300-38-44);
  expect(effectiveDefense(blocked)).toBe(15);
  foe.ward = false;
  foe.sunderedUntil = "ally";
  expect(effectiveDefense(get(cast(),foe.id))).toBe(10);
  delete foe.sunderedUntil;
  const after = cast();
  const clear = get(after,foe.id);
  clear.skills = [skill("dispel")];
  const clean = useSkill({ ...after, phase:"enemy", selectedUnitId:foe.id }, "dispel", foe.id);
  expect(get(clean,foe.id).pierced).toBeUndefined();
  expect(get(after,user.id).cooldowns.piercing_shot).toBe(2);
});

test("level one Volley and Sweep swap availability, impossible weapons leave no skill row", () => {
  const id = "unit_fighter";
  const s = fieldLineup(base,4,[id],1,{},[],{ [id]:"bow" });
  const user = get(s,"fighter");
  s.phase = "ally";
  s.selectedUnitId = user.id;
  Object.assign(user,at(4));
  const foe = Object.assign(get(s,"enemy_fighter"),at(6));
  expect(user.unavailableSkills?.map(k => k.id)).toEqual(["sweep"]);
  const shot = previewArea(s,user.id,"volley",foe)!;
  expect(shot.hits[0].damage).toBe(Math.round((user.stats.attack-foe.stats.defense)/2));
  expect(get(shot.result,user.id).cooldowns.volley).toBe(2);
  const slayer = fieldLineup(base,4,[id],10,{},[id]).units[0];
  expect(slayer.unavailableSkills?.map(k=>k.id)).toEqual(["sweep"]);
  expect(ranger("fighter").user.unavailableSkills ?? []).toHaveLength(0);
});

test("a downed Ranger loses the aim chain", () => {
  const { s, user, foe } = ranger();
  user.aimBonus = 0.75;
  user.hp = 1;
  const hit = attackUnit({ ...s, phase:"enemy",selectedUnitId:foe.id }, user.id);
  expect(get(hit,user.id).hp).toBe(0);
  expect(get(hit,user.id).aimBonus).toBeUndefined();
});

test.each(["unit_scout","unit_fighter"] as const)("%s trains for the same bow path on both sides", unit => {
  const archer = { class: unit, weapon: "bow" };
  const fight = { title: "Archers", description: "On the ridge.", ambush: false,
    difficulty: "even" as const, goal: { type: "defeat_all" as const },
    cast: [archer], guests: [{ ...archer, character: "guide" }] };
  const member = { id: "hero", unit, weapon: "bow" };
  const party = { members: [member], guests: ["guide"], stash: [] };
  for (const level of [5,9,10,22]) {
    const units = prepareBattle(fight, "story", 1, level, party)!.initialState!.units;
    const named = { ...fight, cast: [{ ...archer, promotion: unit + ":ranger" }] };
    expect(units).toEqual(prepareBattle(named, "story", 1, level, party)!.initialState!.units);
    expect(units.map(u => u.id)).toEqual(["hero", "guide", "enemy_1"]);
    for (const u of units) {
      expect(u.weapon?.id).toBe("bow");
      expect(u.promotedLetters).toBe(level >= 10 ? "RA" : undefined);
    }
  }
  const progress = { level: 22, growth: [{ from: 1, focus: ["attack", "speed"] as ("attack"|"speed")[] }] };
  const veteran = prepareBattle(fight, "story", 1, 22, { ...party, members: [{ ...member, progress }] })!.initialState!.units[0];
  expect(veteran.weapon?.id).toBe("bow");
  expect(veteran.promotedLetters).toBeUndefined();
});
