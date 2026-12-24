import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { actionTap, confirmAction, type ActionFocus } from "../components/actionTap";
import { SkillList } from "../components/BattleSkills";
import { AreaHits } from "../components/AreaHits";
import AreaPanel from "../components/AreaPanel";
import { latestEvent } from "../components/latestEvent";
import { castingMoves } from "../src/engine/core/actionReach";
import { previewArea, castArea } from "../src/engine/core/area";
import { endPhase, type BattleState, type Tile } from "../src/engine/core/battleState";
import { previewAttack } from "../src/engine/core/combat";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { pathTargets } from "../src/engine/core/spellstrike";
import { skillStatus } from "../src/engine/core/skills";
import { TokenView } from "../src/engine/scene/tokenView";
import { changes, Playback } from "../src/engine/scene/playback";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions, weaponsFor } from "../src/translate/promotions";
import { skillsById, skillsSchema } from "../src/translate/skillRegistry";
import { fieldLineup, defaultTicks } from "../src/translate/standaloneParty";

const id = "the-proving-ground";
const base = prepareBattle(id)!.initialState!;
const focus = ["attack", "magic"] as const;
const spell = skillsById.get("spellstrike")!;
const tile = (column: number, row: number) => ({ column, row });
const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

for (const [origin, variant, start, own] of [
  ["unit_fighter", "unit_fighter_speed", "sword", "sweep"],
  ["unit_class_mage", "unit_mage_speed", "staff", "flame_cross"],
]) {
  const team = [origin, variant], pair = { [origin]: focus, [variant]: focus };
  const promotions = team.map(key => key + ":battlemage");
  test(origin + " and variant need level 10 and keep their starting weapon and stats", () => {
    expect(eligiblePromotions({ promotions }, 9, pair, base)).toEqual([]);
    expect(eligiblePromotions({ promotions }, 10, pair, base)).toEqual(promotions);
    const before = fieldLineup(base, 4, team, 10, pair);
    const after = fieldLineup(base, 4, team, 10, pair, promotions);
    expect(after.units.map(u => u.stats)).toEqual(before.units.map(u => u.stats));
    expect(after.units.slice(2)).toEqual(before.units.slice(2));
    for (const unit of after.units.slice(0, 2)) {
      expect(unit).toMatchObject({ promotedLetters: "BM", weapon: { id: start } });
    }
  });

  test.each(["sword", "staff"])(origin + " with %s attacks by weapon and lists only its own starting skill", weapon => {
    const s = fieldLineup(base, 4, team, 10, pair, promotions, { [origin]: weapon });
    const [user,, enemy] = s.units;
    s.phase = "ally";
    Object.assign(enemy, tile(user.column, user.row - 1));
    expect(user.attackType).toBe(weapon === "staff" ? "magic" : "physical");
    expect(user.stats.range).toBe(weapon === "staff" ? 2 : 1);
    expect(user.weapon?.contact).toBe(weapon === "staff" ? "ranged" : "melee");
    expect(user.skills.map(skill => skill.id)).toEqual(weapon === start || own === "flame_cross" ? [own, spell.id] : [spell.id]);
    expect(previewAttack(s, user.id, enemy.id)?.damage).toBe(
      (weapon === "staff" ? user.stats.magic : user.stats.attack) - 10);
    if (weapon !== start && own === "sweep") {
      const html = renderToStaticMarkup(<SkillList user={user} state={s} choose={vi.fn()} cancel={vi.fn()} />);
      expect(html).toContain("Needs the " + start);
      expect(html).toContain("disabled");
      expect(previewArea(s, user.id, own, enemy)).toBeNull();
    }
  });
}

test("hybrid weapon choices persist and clear independently of the pure Slayer default", () => {
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_: string, value: string) => { raw = value; }, getItem: () => raw });
  try {
    const promotions = ["unit_fighter:battlemage", "unit_class_mage:battlemage"];
    const weapons = { unit_fighter: "staff", unit_class_mage: "sword" };
    const pair = { unit_fighter: focus, unit_class_mage: focus };
    saveStandaloneLineup(id, defaultTicks(base), 10, pair, promotions, weapons);
    const saved = loadStandaloneLineup(id);
    expect(eligiblePromotions(saved, 10, pair, base)).toEqual(promotions);
    expect(weaponsFor(saved, promotions)).toEqual(weapons);
    expect(weaponsFor(saved, [])).toEqual({});
    expect(weaponsFor({}, promotions)).toEqual({ unit_fighter: "sword", unit_class_mage: "staff" });
    expect(weaponsFor({}, ["unit_fighter"])).toEqual({ unit_fighter: "axe" });
  } finally { vi.unstubAllGlobals(); }
});

function lab(weapon = "sword", origin = "unit_fighter") {
  const s = structuredClone(fieldLineup(base, 4, defaultTicks(base), 10, { [origin]: focus },
    [origin + ":battlemage"], { [origin]: weapon }));
  const user = s.units.find(u => u.faction === "ally" && u.rosterRef === origin)!;
  s.phase = "ally";
  s.selectedUnitId = user.id;
  const target = get(s, "enemy_fighter");
  Object.assign(user, tile(4, 4));
  Object.assign(target, tile(8, 4));
  const preview = (aim: Tile = target, landing?: Tile) => previewArea(s, user.id, spell.id, aim, undefined, landing);
  return { s, user, target, preview };
}

test.each(["sword", "staff"])("%s marks exactly the eight rays up to four steps and no approach casts", weapon => {
  const { s, user, target, preview } = lab(weapon);
  expect(castingMoves(s, spell.id)).toEqual([]);
  for (const other of s.units) if (other !== user && other !== target) other.defeated = true;
  for (let row = 0; row < 10; row++) for (let column = 0; column < 10; column++) {
    const x = Math.abs(4 - column), y = Math.abs(4 - row);
    if (!x && !y) continue;
    Object.assign(target, tile(column, row));
    const valid = Math.max(x, y) <= 4 && (x === y || !x || !y);
    const p = preview();
    expect(!!p).toBe(valid);
    if (valid && p && "event" in p) expect(p.event.tiles).toHaveLength(Math.max(x, y));
  }
});

test("staff can aim at an empty tile, hitting allies and hidden bystanders without moving", () => {
  const { s, user, preview } = lab("staff");
  Object.assign(get(s, "guard"), tile(3, 3));
  Object.assign(get(s, "enemy_scout"), tile(2, 2), { stealth: { hidden: true, bonus: .5 } });
  const p = preview(tile(1, 1))!;
  expect(p.hits.map(h => h.hit.id)).toEqual(["enemy_scout", "guard"]);
  expect(p.friendly).toBe(true);
  expect(renderToStaticMarkup(<AreaHits preview={p} />)).toContain("(yours)");
  for (const h of p.hits) expect(get(p.result, h.hit.id).hp).toBe(h.hit.hp - h.damage);
  expect(get(p.result, user.id)).toMatchObject({ column: 4, row: 4, hasMoved: false, hasAttacked: true, hasActed: false });
  expect(get(moveUnit(p.result, 4, 5), user.id).row).toBe(5);
});

test.each([["unit_fighter", 18, 23], ["unit_class_mage", 23, 18]] as const)(
  "%s deals separate Fire and sword hits, ends the turn and cannot undo", (origin, fire, sword) => {
    const { s, user, target, preview } = lab("sword", origin);
    Object.assign(user, { exactSpeed: 100 });
    const p = preview()!;
    expect(p.hits).toHaveLength(1);
    expect(p.hits[0]).toMatchObject({ damage: fire, secondDamage: sword, targetHpAfter: target.hp - fire - sword });
    expect(renderToStaticMarkup(<AreaHits preview={p} />)).toContain(fire + " Fire + " + sword + " sword");
    const after = castArea(s, user.id, spell.id, target);
    expect(after).toEqual(p.result);
    expect(get(after, target.id).hp).toBe(target.hp - fire - sword);
    expect(get(after, user.id)).toMatchObject({ column: 7, row: 4, facing: "right", hasActed: true,
      hasMoved: true, cooldowns: { spellstrike: 1 } });
    expect(changes(s, after).moves).toEqual([]);
    expect(undoMove(after)).toBe(after);
    expect(latestEvent(after)).toBe("Battlemage's Spellstrike hit Enemy Slayer for " + fire + " Fire + " + sword);
    const next = endPhase(endPhase(after));
    expect(skillStatus(next, get(next, user.id), spell)).toBe("Ready next turn");
    const ready = endPhase(endPhase(next));
    expect(skillStatus(ready, get(ready, user.id), spell)).toBe("Ready");
  });

test("an adjacent charge can stay put, or land beyond the target and bypass a raised shield", () => {
  const { user, target, preview } = lab();
  Object.assign(target, tile(5, 4), { facing: "left", shield: { fraction: .5, priorFacing: "left" } });
  const front = preview()!;
  expect(get(front.result, user.id)).toMatchObject(tile(4, 4));
  expect(front.hits[0]).toMatchObject({ damage: 18, secondDamage: 12 });
  const rear = preview(target, tile(6, 4))!;
  expect(get(rear.result, user.id)).toMatchObject({ column: 6, row: 4, facing: "left" });
  expect(rear.hits[0]).toMatchObject({ damage: 18, secondDamage: 23 });
  expect(preview(target, tile(6, 5))).toBeNull();
});

test("a surrounded or hidden target is unavailable, a blocked approach uses the closest free landing", () => {
  const { s, user, target, preview } = lab();
  expect(preview(tile(6, 4))).toBeNull();
  target.stealth = { hidden: true, bonus: .5 };
  expect(preview()).toBeNull();
  delete target.stealth;
  Object.assign(get(s, "guard"), tile(7, 4));
  expect(get(preview()!.result, user.id)).toMatchObject(tile(8, 3));
  Object.assign(get(s, "scout"), tile(8, 3));
  Object.assign(get(s, "mage"), tile(8, 5));
  Object.assign(get(s, "enemy_guard"), tile(9, 4), { downed: true, hp: 0 });
  expect(preview()).toBeNull();
  expect(pathTargets(s, user, spell)).not.toContainEqual(tile(8, 4));
});

test("the Fire consumes Elemental Shield, then the sword strikes without retaliation", () => {
  const { user, target, preview } = lab();
  target.elementalShield = true;
  const p = preview()!;
  expect(p.hits[0]).toMatchObject({ damage: 0, stopped: true, secondDamage: 23 });
  expect(get(p.result, target.id).elementalShield).toBeUndefined();
  expect(get(p.result, target.id).hp).toBe(target.hp - 23);
  expect(get(p.result, user.id).hp).toBe(user.hp);
});

test("after a move, lethal Fire still lands the caster but skips the sword", () => {
  const { s, user, target } = lab();
  target.hp = 18;
  const moved = moveUnit(s, 5, 4);
  const p = previewArea(moved, user.id, spell.id, target)!;
  expect(p.hits[0].secondDamage).toBeUndefined();
  expect(get(p.result, target.id)).toMatchObject({ downed: true, downCount: 2 });
  expect(get(p.result, user.id)).toMatchObject({ column: 7, row: 4, hasActed: true });
  expect(undoMove(p.result)).toBe(p.result);
});

test.each(["Hold the Line", "Confront"])("%s stops at the first empty held tile and cuts the Fire short", stance => {
  const { s, user, target, preview } = lab();
  const holder = get(s, "enemy_guard");
  Object.assign(holder, tile(6, 3), { facing: "down" });
  if (stance === "Confront") holder.confronting = { priorFacing: "down" };
  else holder.shield = { holding: true, fraction: .5, priorFacing: "down" };
  Object.assign(get(s, "enemy_scout"), tile(5, 4));
  const p = preview()!;
  expect(p.hits.map(h => h.hit.id)).toEqual(["enemy_scout"]);
  expect(get(p.result, target.id).hp).toBe(target.hp);
  expect(get(p.result, user.id)).toMatchObject({ column: 6, row: 4, hasActed: true, cooldowns: { spellstrike: 1 } });
  expect(renderToStaticMarkup(<AreaPanel skill={spell} preview={p} />)).toContain("Stopped by Enemy Guardian");
  Object.assign(get(s, "scout"), tile(6, 4));
  const through = preview(target, tile(8, 3))!;
  expect(get(through.result, user.id)).toMatchObject(tile(8, 3));
  expect(through.hits.find(h => h.hit.id === target.id)?.secondDamage).toBe(23);
});

test.each(["sword", "staff"])("%s previews on the first double tap and casts on the second", weapon => {
  const { s, user, target } = lab(weapon);
  const focus: ActionFocus = { kind: "area", actionId: spell.id, centre: null, id: null };
  const tap = (time: number) => ({ ...tile(target.column, target.row), time });
  const first = actionTap(s, focus, tap(0));
  const second = actionTap(s, first.focus!, tap(60), first.previousTap);
  expect(second.state).toBe(s);
  const aim = weapon === "sword" ? actionTap(s, second.focus!, tile(9, 4)) : second;
  const third = actionTap(s, aim.focus!, tap(120), aim.previousTap);
  expect(third.state).toBe(s);
  const fourth = actionTap(s, third.focus!, tap(180), third.previousTap);
  expect(fourth.focus).toBeNull();
  expect(get(fourth.state, user.id).column).toBe(weapon === "sword" ? 9 : 4);
});

test("one landing tap selects, two cast there exactly like Confirm", () => {
  const { s, user, target } = lab();
  const focus: ActionFocus = { kind: "area", actionId: spell.id, centre: null, id: null };
  const first = actionTap(s, focus, { ...tile(target.column, target.row), time: 0 });
  const preview = actionTap(s, first.focus!, { ...tile(target.column, target.row), time: 50 }, first.previousTap);
  const landing = tile(9, 4);
  const one = actionTap(s, preview.focus!, { ...landing, time: 100 }, preview.previousTap);
  expect(one.state).toBe(s);
  expect(one.focus).toMatchObject({ landing });
  const two = actionTap(s, one.focus!, { ...landing, time: 180 }, one.previousTap);
  expect(two).toEqual(confirmAction(s, one.focus!));
  expect(get(two.state, user.id)).toMatchObject({ ...landing, hasActed: true });
  expect(two.previousTap).toBeNull();
});

test("a held landing is exempt, but the same square stops a charge to a different landing", () => {
  const { s, user, target, preview } = lab();
  Object.assign(get(s, "enemy_guard"), tile(7, 3), { confronting: { priorFacing: "left" } });
  expect(preview()!.hits[0].secondDamage).toBe(23);
  const stopped = preview(target, tile(9, 4))!;
  expect(stopped.hits).toEqual([]);
  expect(get(stopped.result, user.id)).toMatchObject(tile(7, 4));
  expect(get(stopped.result, target.id).hp).toBe(target.hp);
});

test("a charge animates Fire, movement and the sword hit in order", async () => {
  const { s, preview, target } = lab();
  const after = preview()!.result;
  const view = new TokenView({} as Phaser.Scene, s, 1);
  const numbers = vi.spyOn(view, "numbers").mockImplementation(() => {});
  const walk = vi.spyOn(view, "walk");
  const strike = vi.spyOn(view, "strike");
  const tick = async (time: number) => {
    view.tick(time);
    await new Promise<void>(resolve => setImmediate(resolve));
  };
  view.tick(100);
  const play = new Playback(view, after, s, null, () => view.cancel());
  await tick(200);
  expect(get(view.state, target.id).hp).toBe(target.hp - 18);
  expect(walk).not.toHaveBeenCalled();
  await tick(490);
  expect(walk).toHaveBeenCalledOnce();
  expect(strike).not.toHaveBeenCalled();
  await tick(610);
  expect(strike).toHaveBeenCalledOnce();
  await tick(740);
  expect(numbers.mock.calls.map(([hits]) => hits.map(h => h.amount))).toEqual([[-18], [-23]]);
  await tick(860);
  await play.done;
  expect(view.state).toBe(after);
});

test("Fire metadata covers both Firestorms, Flame Cross, Flare, Spellstrike, Cleansing Fire and Detonate", () => {
  expect([...skillsById.values()].filter(s => s.element === "fire").map(s => s.id).sort())
    .toEqual(["archmage_firestorm", "cleansing_fire", "detonate", "firestorm", "flame_cross", "flare", "spellstrike"]);
  const registry = { schema_version: "1.16", skills: [spell] };
  expect(skillsSchema.safeParse(registry).success).toBe(true);
  for (const change of [{ element: "unknown" }, { contact: "melee" }, { channel: { turns: 1 } },
    { area: { shape: "path", charge_weapon: "missing" } }]) {
    expect(skillsSchema.safeParse({ ...registry, skills: [{ ...spell, ...change }] }).success).toBe(false);
  }
});
