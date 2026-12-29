import { weaponsById } from "../src/translate/weapons";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { actionTap, cancelAction, confirmAction, type ActionFocus } from "../components/actionTap";
import { ItemList, SkillList } from "../components/BattleSkills";
import { ShieldChoice } from "../components/Shield";
import { selectUnit, type BattleState, type Tile } from "../src/engine/core/battleState";
import { castingMoves } from "../src/engine/core/actionReach";
import { moveUnit, sameTile } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";

const tile = (column: number, row: number) => ({ column, row });
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
type Step = ReturnType<typeof actionTap>;

function setup(actionId: string, range = 1): Step {
  const state = selectUnit(prepareBattle("the-proving-ground")!.initialState!, "fighter");
  const user = unit(state, "fighter");
  Object.assign(user, tile(4, 6), { facing: "right" });
  Object.assign(unit(state, "enemy_scout"), tile(9, 0));
  const skill = skillsById.get(actionId);
  if (actionId === "flame_cross") user.weapon = weaponsById.get("staff");
  user.skills = skill ? [skill] : [];
  const target = unit(state, actionId === "guard_bash" ? "enemy_guard" : "guard");
  if (!skill?.area) Object.assign(target, tile(4, 6 - range), { hp: 1 });
  if (!skill) Object.assign(target, { hp: 0, downed: true, downCount: 2 });
  const focus: ActionFocus = skill?.area ? { kind: "area", actionId, id: null, centre: null }
    : { kind: skill ? "skill" : "item", actionId, id: null };
  return { state, focus, previousTap: null };
}

function tap(step: Step, target: Tile, time: number) {
  return actionTap(step.state, step.focus!, { ...target, time }, step.previousTap);
}
function pair(step: Step, target: Tile, time = 0) {
  return tap(tap(step, target, time), target, time + 60);
}

test.each([
  ["flame_cross", "cast"], ["sweep", "cast"], ["mend", "heal"],
  ["guard_bash", "attack"], ["smelling_salts", "item"], ["firestorm", "channel_began"],
])("%s previews on the first pair and uses on the second without carry-over", (id, event) => {
  const initial = setup(id);
  const target = tile(4, 5);
  const preview = pair(initial, target);
  expect(preview.state).toBe(initial.state);
  expect(preview.previousTap).toBeNull();
  expect(preview.focus?.kind === "area" ? preview.focus.centre : preview.focus?.id)
    .toEqual(preview.focus?.kind === "area" ? target : id === "guard_bash" ? "enemy_guard" : "guard");
  const third = tap(preview, target, 120);
  expect(third.state).toBe(initial.state);
  expect(third.focus).toEqual(preview.focus);
  const done = tap(third, target, 180);
  expect(done.state.log[0].type).toBe(event);
  expect(done.focus).toBeNull();
  expect(done.previousTap).toBeNull();
});

test("single then double uses, but a pair on a different target only re-aims", () => {
  const first = tap(setup("flame_cross"), tile(4, 3), 0);
  const single = tap(first, tile(4, 3), 350);
  expect(single.state).toBe(first.state);
  expect(tap(single, tile(4, 3), 420).state.log[0].type).toBe("cast");
  const changed = pair(first, tile(5, 3), 50);
  expect(changed.state).toBe(first.state);
  expect(changed.focus).toMatchObject({ centre: tile(5, 3) });
});

test("a channel asks about an occupied tile only on use, from Confirm or another pair", () => {
  const start = setup("firestorm");
  const target = tile(4, 6);
  const preview = pair(start, target);
  expect(preview.focus).toMatchObject({ centre: target, ask: undefined });
  const ask = pair(preview, target, 120);
  expect(confirmAction(preview.state, preview.focus!)).toEqual(ask);
  expect(ask.state).toBe(start.state);
  expect(ask.focus).toMatchObject({ ask: "fighter" });
  if (ask.focus?.kind !== "area") throw Error("missing channel choice");
  const fixed = confirmAction(ask.state, ask.focus);
  const follow = confirmAction(ask.state, { ...ask.focus, follow: "fighter" });
  expect(unit(fixed.state, "fighter").channel?.target).toMatchObject({ kind: "area", centre: target });
  expect(unit(follow.state, "fighter").channel?.target).toEqual({ kind: "unit", unitId: "fighter" });
});

test.each(["flame_cross", "firestorm", "mend", "guard_bash", "smelling_salts"])(
  "%s can approach, cancel with the original facing, or use after a second pair", id => {
    const start = setup(id, 3);
    const area = start.focus?.kind === "area";
    const target = tile(4, area ? 0 : 3);
    const options = castingMoves(start.state, id, id === "smelling_salts");
    const from = options.find(o => sameTile(o.target, target))?.from;
    expect(from).toEqual({ ...tile(4, 4), steps: 2 });
    const preview = pair(start, target);
    expect(unit(preview.state, "fighter")).toMatchObject({ ...tile(4, 4), hasMoved: true, hasAttacked: false });
    expect(preview.state.log).toEqual([]);
    expect(castingMoves(preview.state, id, id === "smelling_salts")).toEqual([]);
    const cancel = cancelAction(preview.state, preview.focus!);
    expect(cancel.state).toBe(start.state);
    expect(unit(cancel.state, "fighter")).toMatchObject({ ...tile(4, 6), facing: "right" });
    expect(cancel.focus).toEqual(start.focus);
    const done = pair(preview, target, 120);
    expect(done.state.log.length).toBeGreaterThan(0);
    expect(done).toEqual(confirmAction(preview.state, preview.focus!));
  });

test("Sweep has no distant centres, and a manual move leaves no approach", () => {
  expect(castingMoves(setup("sweep").state, "sweep")).toEqual([]);
  const s = setup("flame_cross").state;
  expect(castingMoves(s, "flame_cross").some(m => sameTile(m.target, tile(4, 2)))).toBe(false);
  expect(castingMoves(moveUnit(s, 4, 5), "flame_cross")).toEqual([]);
});

test("a distant recipient enables the skill or item list entry", () => {
  for (const id of ["mend", "smelling_salts"]) {
    const { state } = setup(id, 3);
    unit(state, "fighter").unavailableSkills = []; // Isolate the recipient skill from unequipped Volley.
    if (id === "smelling_salts") unit(state, "fighter").slots = [id, null];
    const List = id === "mend" ? SkillList : ItemList;
    const html = renderToStaticMarkup(<List state={state} user={unit(state, "fighter")}
      choose={() => {}} cancel={() => {}} />);
    expect(html).not.toContain("disabled");
    expect(html).toContain(id === "mend" ? "Mend" : "Smelling Salts");
  }
});

test("Raise Shield occupies the first action slot like Confirm", () => {
  const noop = () => {};
  const html = renderToStaticMarkup(<ShieldChoice unit={unit(setup("sweep").state, "guard")}
    wait={noop} aim={noop} cancel={noop} />);
  expect(html).toMatch(/class="actions"><button class="primary">.*Raise Shield<\/button><button>.*Wait<\/button>/);
});
