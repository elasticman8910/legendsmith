import { expect, test, vi } from "vitest";
import { screenBattle } from "../components/screenBattle";
import { revealPractice } from "../app/battle/reveal";
import { prepareBattle } from "../src/translate/prepareBattle";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { battleIndexSchema, loadBattleIndex } from "../src/translate/battleIndex";
import { defaultTicks, fieldLineup, practicePreferences } from "../src/translate/standaloneParty";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { resolveBattle } from "../src/engine/core/resolution";
import { openFormation, startBattle, retryBattle } from "../src/engine/core/formation";
import { scaledBattle } from "../src/translate/fixedBattle";
import input from "../data/battles/slay_the_brute.json";

const slots = ["fighter","guard","scout","mage","acolyte","monk","unit_scout_attack","unit_mage_speed"];
const ambush = "bandit-ambush";
const villager = "protect-the-villager";
const brute = "slay-the-brute";
const battles = [
  [ambush,5,[1,1,2,4,5,6],[2,0,1,1,0,0]],
  ["hold-the-pass",5,[1,1,2,3,4,5,6,7],[0,0,0,0,0,0,0,0]],
  [villager,5,[1,1,3,4,5,6],[1,-1,-2,-1,-1,-1]],
  ["the-ember-circle",10,[1,1,2,3,4,5,6],[1,0,-1,-1,-2,-1,-1]],
  [brute,10,[1,1,3,4,3,5,6],[3,0,0,0,0,0,0]],
] as const;

for (const [id, level, joins, offsets] of battles) {
  const battle = prepareBattle(id, "standalone")!;
  const scaled = battle.scaled!;
  const foes = scaled.config.units.filter(u => u.faction === "enemy");
  test.each([1,2,3,4,5,6,7,8])(id + " at size %i", size => {
    expect(battle.initialState!.fixedLevel).toBe(level);
    expect(battle.party?.max).toBe(4);
    expect(foes.map(u => u.joins_at)).toEqual(joins);
    expect(foes.map(u => u.level_offset)).toEqual(offsets);
    for (const rank of [1,level,40]) {
      const s = scaledBattle(scaled, rank, size)!;
      const allies = s.units.filter(u => u.faction === "ally" && !u.guest);
      expect(allies.map(u => u.id)).toEqual(slots.slice(0,size));
      expect(allies.every(u => u.level === rank)).toBe(true);
      const enemies = s.units.filter(u => u.faction === "enemy");
      expect(enemies.map(u => [u.id,u.level])).toEqual(foes.flatMap((u,i) =>
        joins[i] <= size ? [[u.id, Math.min(40,Math.max(1,rank+offsets[i]))]] : []));
      expect(s.exit_triggers.every(t => enemies.some(u => u.id === t.target_id))).toBe(true);
      const actual = startBattle(s,openFormation(s,battle.deployment),battle.deployment)!;
      expect(actual.units.length).toBe(s.units.length);
      expect(actual.rules).toMatchObject({ enemy_ai:"scored", second_hit:true, defeat_rule:"downed" });
    }
  });
}

test("the archer trains both stats before promoting and keeps the bow", () => {
  for (const level of [9,10]) {
    const s = prepareBattle(ambush, "standalone", 6, level)!.initialState!;
    const archer = s.units.find(u => u.id === "bandit_archer")!;
    expect(archer.weapon?.id).toBe("bow");
    expect(archer.promotedLetters).toBe(level === 10 ? "RA" : undefined);
    const player = fieldLineup(s, 6, ["unit_scout"], level, { unit_scout:["speed","attack"] },
      ["unit_scout:ranger"], {unit_scout:"bow"}).units[0];
    expect(archer.stats).toEqual(player.stats);
  }
});

test("objectives and triggers track actual enemy IDs, even out of join order", () => {
  const battle = prepareBattle(brute,"standalone")!.scaled!;
  const exit_triggers = ["bandit_1","bandit_2","bandit_4"].map(target_id => ({
    condition:"hp_below_pct" as const, action:"flee_battle" as const, target_id, threshold:0.25,
  }));
  const config = { ...battle.config, exit_triggers, objectives:{ ...battle.config.objectives,
    lose:[{ type:"unit_dies" as const, target_id:"bandit_4" }] } };
  for (const size of [2,3]) {
    const s = scaledBattle({ ...battle, config }, 10, size)!;
    expect(s.objectives.lose.length).toBe(size-2);
    expect(s.exit_triggers.map(t => t.target_id)).toEqual(size === 2 ? ["bandit_1"] : ["bandit_1","bandit_2","bandit_4"]);
  }
});

test("1.4 defaults and rejection of incompatible files", () => {
  const change = (fields: object) => validateBattleConfig({ ...input,
    units: input.units.map(u => u.id === "brute" ? { ...u, ...fields } : u) });
  const defaults = change({ level_offset: undefined, joins_at: undefined });
  expect(defaults.ok && defaults.config.units.find(u => u.id === "brute")).toMatchObject({ level_offset:0, joins_at:1 });
  expect(change({ joins_at:2 }).ok).toBe(false);
  expect(validateBattleConfig({ ...input, schema_version:"1.3" }).ok).toBe(false);
  const denied = change({ roster_ref:"unit_fighter", promotion:"unit_fighter", weapon:"axe" });
  expect(!denied.ok && denied.errors.join(" ")).toMatch(/brute.*cannot equip axe/);
  const entry = loadBattleIndex().find(e => e.id === brute)!;
  for (const patch of [{ level:41 }, { tuned:{min:6,max:3} }, { party:{max:9} }, { defeat_rule:"death" }]) {
    expect(battleIndexSchema.safeParse([{ ...entry, ...patch }]).success).toBe(false);
  }
});

test("the Villager grows without training and never fills a slot or keeps the party alive", () => {
  const s = prepareBattle(villager, "standalone", 4, 16)!.initialState!;
  const party = defaultTicks(s);
  expect(party).toHaveLength(4);
  const team = fieldLineup(s,4,party);
  const guest = team.units.find(u => u.guest)!;
  expect(guest).toMatchObject({ id:"villager", level:16, stats:{hp:90,attack:20,defense:10,magic:20,resistance:10,speed:10,move:3,range:1} });
  expect(guest.skills.map(k => k.id)).toEqual(["field_dressing"]);
  expect(guest.slots).toBeUndefined();
  expect(resolveBattle({ ...team, units:team.units.map(u => u.guest ? { ...u, defeated:true } : u) }).outcome).toBe("defeat");
  for (const u of team.units) if (u.faction === "ally" && !u.guest) u.defeated = true;
  expect(resolveBattle(team).outcome).toBe("defeat");
});

test("the enemy depends on the selected size even when the player takes fewer units", () => {
  const s = prepareBattle(brute,"standalone")!.initialState!;
  const team = (n: number) => fieldLineup(s,4,defaultTicks(s).slice(0,n)).units.filter(u => u.faction === "enemy");
  expect(team(2)).toEqual(team(4));
  expect(team(2)).toHaveLength(5);
});

test("no hidden setup crosses the screen boundary, reveal validates id, size and level", async () => {
  const battle = prepareBattle(ambush,"standalone")!;
  const screen = screenBattle(ambush,battle);
  expect(JSON.stringify(screen)).not.toMatch(/Bandit Leader|bandit_leader|bandit_archer|Bandit Cutthroat|joins_at|level_offset/);
  expect(screen.initialState!.units.every(u => u.faction === "ally")).toBe(true);
  const revealed = await revealPractice(ambush,6,20);
  expect(revealed.units).toHaveLength(6);
  expect(revealed.units[0]).toMatchObject({id:"bandit_leader",level:22});
  expect(revealed.exit_triggers).toEqual([]);
  for (const invalid of [undefined,0,1.5,"5",41]) {
    await expect(revealPractice(ambush,invalid,10)).rejects.toThrow();
    await expect(revealPractice(ambush,4,invalid)).rejects.toThrow();
  }
  await expect(revealPractice(brute,4,10)).rejects.toThrow();
  await expect(revealPractice("unknown",4,10)).rejects.toThrow();
  const full = prepareBattle(ambush,"standalone",6,20)!.initialState!;
  const first = startBattle(full,openFormation(full,battle.deployment),battle.deployment)!;
  expect(retryBattle(first,battle.deployment).playing).toEqual(first);
});

test("scaled preferences preserve two picks at size six and fall back for old and invalid saves", () => {
  const s = prepareBattle(brute,"standalone")!.initialState!;
  const picks = defaultTicks(s).slice(0,2);
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_: string, v: string) => raw=v, getItem: () => raw });
  try {
    saveStandaloneLineup(brute,picks,20,{},[],{},{size:6});
    expect(practicePreferences(s,4,loadStandaloneLineup(brute))).toMatchObject({size:6,level:20,chosen:picks});
    for (const bad of [picks, {lineup:picks,level:20}, {lineup:picks,enemy:{size:0},level:5}, {lineup:picks,enemy:{size:3},level:41}]) {
      expect(practicePreferences(s,4,bad)).toMatchObject({size:4,level:10,chosen:defaultTicks(s)});
    }
  } finally { vi.unstubAllGlobals(); }
});
