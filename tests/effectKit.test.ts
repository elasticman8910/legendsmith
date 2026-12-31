import { expect, test, vi } from "vitest";
import data from "../data/skills_registry.json";
import { fallback, presentationSchema, type Presentation } from "../src/translate/presentation";
import { isPassive, presentations, skillsById, skillsSchema } from "../src/translate/skillRegistry";
import { prepareBattle } from "../src/translate/prepareBattle";
import { castArea } from "../src/engine/core/area";
import { selectUnit, type BattleState } from "../src/engine/core/battleState";
import { raiseShield } from "../src/engine/core/shield";
import { useSkill } from "../src/engine/core/skills";
import { MotionBoard } from "../src/engine/scene/motion";
import { motionScale, Playback } from "../src/engine/scene/playback";
import { eventClip, playClip, starts } from "../src/engine/scene/skillClip";
import { TokenView } from "../src/engine/scene/tokenView";

const base = () => prepareBattle("the-proving-ground")!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const tile = (column: number, row: number) => ({ column, row });
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function clock(before: BattleState, scale = 1) {
  const scroll = vi.fn();
  const scene = { cameras: { main: { setScroll: scroll } } } as unknown as Phaser.Scene;
  const view = new TokenView(scene, before, scale);
  vi.spyOn(view, "numbers").mockImplementation(() => {});
  const frame = async (ms: number) => {
    view.tick(100 + ms);
    await flush();
  };
  view.tick(100);
  return { view, frame, scroll };
}

test("all active entries validate before fallback and use named presentation effects", () => {
  expect(data.schema_version).toBe("1.42");
  const active = data.skills.filter(s => !isPassive(s.effect.type));
  const added = active.filter(s => ["gore", "web", "howl", "brood", "roar"].includes(s.id));
  expect(added.map(s => s.id)).toEqual(["gore", "web", "howl", "brood", "roar"]);
  expect(active.filter(s => !added.includes(s))).toHaveLength(66);
  for (const skill of active) {
    expect(presentationSchema.parse(skill.presentation)).toEqual(skill.presentation);
    expect(presentations.get(skill.id)).toEqual(skill.presentation);
    expect(skillsById.get(skill.id)).not.toHaveProperty("presentation");
  }
});

test.each([undefined, { pose: "cast", effects: [{ type: "pulse", color: "#fff", on: "user" }] },
  { pose: "guard", effects: [{ type: "unknown" }] }])("bad or absent data gives a complete gold cast %j", async presentation => {
  const parsed = skillsSchema.parse({ ...data, skills: [{ ...data.skills[0], presentation }] });
  const style = parsed.skills[0].presentation ?? fallback;
  const before = base();
  const { view, frame } = clock(before);
  const pulse = vi.spyOn(view.kit, "pulse");
  const cast = vi.spyOn(view, "cast");
  const user = before.units[0];
  const playing = playClip(view, { user, presentation: style }, before, before, () => false);
  await frame(100);
  expect(cast).toHaveBeenCalledWith(user, "gold");
  expect(pulse).toHaveBeenCalledWith(user, "gold", false);
  await frame(420);
  await playing;
});

test.each([1, .5])("Flame Cross lands on all targets together at scale %s", async scale => {
  const before = selectUnit(base(), "mage");
  const after = castArea(before, "mage", "flame_cross", tile(4, 9));
  const { view, frame } = clock(before, scale);
  const cast = vi.spyOn(view, "cast"), orb = vi.spyOn(view.kit, "projectile");
  const burst = vi.spyOn(view.kit, "burst"), hurt = vi.spyOn(view, "hurt");
  const play = new Playback(view, after, before, null, () => view.cancel());
  expect(cast).toHaveBeenCalledOnce();
  expect(orb).not.toHaveBeenCalled();
  await frame(100 * scale);
  expect(orb).toHaveBeenCalledWith(unit(after, "mage"), tile(4, 9), "orb", "fire");
  await frame(249 * scale);
  expect(burst).not.toHaveBeenCalled();
  expect(hurt).not.toHaveBeenCalled();
  await frame(250 * scale);
  expect(burst).toHaveBeenCalledOnce();
  expect(hurt).toHaveBeenCalledTimes(3);
  expect(view.numbers).toHaveBeenCalledOnce();
  expect(unit(view.state, "fighter").hp).toBe(unit(after, "fighter").hp);
  await frame(540 * scale);
  await play.done;
  expect(view.state).toBe(after);
});

test("Shield Bash hits before shoving, with a single impact shake", async () => {
  const before = selectUnit(base(), "guard");
  const after = useSkill(before, "guard_bash", "fighter");
  const { view, frame } = clock(before);
  const strike = vi.spyOn(view, "strike"), hurt = vi.spyOn(view, "hurt");
  const slide = vi.spyOn(view.kit, "shove"), shake = vi.spyOn(view.kit, "shake");
  const play = new Playback(view, after, before, null, () => view.cancel());
  expect(strike).toHaveBeenCalledOnce();
  expect(hurt).not.toHaveBeenCalled();
  await frame(130);
  expect(shake).toHaveBeenCalledWith("light");
  expect(hurt).toHaveBeenCalledOnce();
  expect(slide).not.toHaveBeenCalled();
  await frame(250);
  expect(slide).toHaveBeenCalledOnce();
  await frame(370);
  await play.done;
  expect(unit(view.state, "fighter").column).toBe(2);
});

test.each(["stealth", "recovery", "raise_shield", "firestorm"])("%s starts once from state alone", async id => {
  const s = base();
  const actor = unit(s, "guard");
  actor.skills = [skillsById.get(id)!];
  const before = selectUnit(s, actor.id);
  const result = id === "raise_shield" ? raiseShield(before, "up")
    : id === "firestorm" ? castArea(before, actor.id, id, tile(4, 7)) : useSkill(before, id, actor.id);
  const after = { ...result, log: [] };
  expect(starts(before, after).map(c => c.presentation)).toEqual([presentations.get(id)]);
  expect(starts(after, before)).toEqual([]);
  const board = new MotionBoard({} as Phaser.Scene, before, 1, vi.fn());
  board.transition(before, after, null);
  expect(board.playing).toBe(true);
  board.skip();
  await board.done;
  expect(board.view.state).toBe(after);
});

test.each(["projectile", "burst", "pulse", "arc", "shake", "shove"] as const)(
  "skip during %s clears both layers and the camera", async kind => {
    const before = selectUnit(base(), "guard");
    const after = useSkill(before, "guard_bash", "fighter");
    const { view, frame, scroll } = clock(before);
    const clip = eventClip(before, after, after.log[0])!;
    const effects: Record<typeof kind, Presentation["effects"]> = {
      projectile: [{ type: "projectile", color: "gold", style: "arrow" }],
      burst: [{ type: "burst", color: "fire" }],
      arc: [{ type: "arc", color: "steel" }],
      shake: [{ type: "shake", style: "strong" }],
      pulse: [{ type: "pulse", color: "heal", on: "target" }],
      shove: [{ type: "shove" }],
    };
    clip.presentation = { pose: "cast", effects: effects[kind] };
    clip.tiles = [tile(3, 9), tile(4, 9)];
    const effect = vi.spyOn(view.kit, kind);
    let skipped = false;
    const playing = playClip(view, clip, before, after, () => skipped);
    await frame(100);
    if (kind === "shove") await frame(220);
    await frame(kind === "shove" ? 270 : 150);
    expect(effect).toHaveBeenCalledOnce();
    skipped = true;
    view.cancel();
    await view.settle(after);
    await playing;
    const ctx = { save: vi.fn() } as unknown as CanvasRenderingContext2D;
    view.kit.draw(ctx, true);
    view.kit.draw(ctx, false);
    expect(ctx.save).not.toHaveBeenCalled();
    expect(scroll).toHaveBeenLastCalledWith(0, 0);
    expect(view.state).toBe(after);
  });

test("off and reduced motion skip shield effects", () => {
  const before = selectUnit(base(), "guard");
  for (const scale of [motionScale("normal", true), motionScale("off", false)]) {
    const board = new MotionBoard({} as Phaser.Scene, before, scale, vi.fn());
    board.transition(before, raiseShield(before, "up"), null);
    expect(board.playing).toBe(false);
  }
});

test("item healing and revival select target pulses, Recovery ticks use the smaller pulse", async () => {
  const s = base();
  for (const [itemId, color] of [["healing_draught", "heal"], ["smelling_salts", "gold"]]) {
    const item = eventClip(s, s, { type: "item", unitId: "guard", targetId: "fighter", itemId, turn: 1, hpAfter: 30 });
    expect(item?.presentation).toEqual({ pose: "cast", effects: [{ type: "pulse", on: "target", color }] });
  }
  const monk = unit(s, "enemy_monk");
  const { view, frame } = clock(s);
  const pulse = vi.spyOn(view.kit, "pulse");
  const tick = eventClip(s, s, { type: "recovered", unitId: monk.id, turn: 2, healed: 24 })!;
  const done = playClip(view, tick, s, s, () => false);
  expect(pulse).toHaveBeenCalledWith(monk, "heal", true);
  await frame(200);
  await done;
});

test("a released Firestorm bursts without a second cast pose", async () => {
  const before = base();
  const mage = unit(before, "mage");
  mage.skills = [skillsById.get("firestorm")!];
  const { view, frame } = clock(before);
  const burst = vi.spyOn(view.kit, "burst"), shake = vi.spyOn(view.kit, "shake");
  const pose = vi.spyOn(view, "cast");
  const clip = eventClip(before, before, { type: "cast", released: true, casterId: mage.id,
    skill: "Firestorm", turn: 2, centre: tile(4, 4), tiles: [tile(4, 4)], hits: [], origin: mage, followUps: 0 })!;
  const done = playClip(view, clip, before, before, () => false);
  expect(pose).not.toHaveBeenCalled();
  expect(burst).toHaveBeenCalledWith(clip.tiles, "fire");
  expect(shake).toHaveBeenCalledWith("strong");
  await frame(290);
  await done;
});

test("enemy Flame Cross including the warning and a fall finishes in 990 ms", async () => {
  const before = base();
  before.phase = "enemy";
  Object.assign(unit(before, "enemy_mage"), tile(4, 5));
  unit(before, "guard").hp = 1;
  const after = castArea(before, "enemy_mage", "flame_cross", tile(4, 9));
  const { view, frame } = clock(before);
  const cast = vi.spyOn(view, "cast"), fall = vi.spyOn(view, "fall");
  const play = new Playback(view, after, before, null, () => view.cancel());
  await frame(319);
  expect(cast).not.toHaveBeenCalled();
  await frame(320);
  expect(cast).toHaveBeenCalledOnce();
  await frame(420);
  await frame(570);
  await frame(690);
  expect(fall).toHaveBeenCalledOnce();
  await frame(989);
  expect(view.state).not.toBe(after);
  await frame(990);
  await play.done;
  expect(view.state).toBe(after);
});
