import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { UnitSheet } from "../components/Prepare";
import { UnitDetails } from "../components/UnitDetails";
import { endPhase } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { candidates } from "../src/engine/core/scoredTurn";
import { previewArea } from "../src/engine/core/area";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, enemyFor, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const mage = "unit_class_mage";
const fighter = "unit_fighter";
const scout = "unit_scout";

function position(id: string) {
  const enemy = enemyFor(base, 20, { enemy: { chosen: [id, scout], promotions: [
    id === mage ? mage + ":sage" : fighter + ":knight", scout + ":trickster",
  ] } });
  const state = fieldLineup(base, 4, [scout], 20, {}, [], {}, enemy);
  const actor = state.units.find(u => u.rosterRef === id)!;
  Object.assign(actor, { column: 4, row: 4, hasMoved: true });
  return { state: { ...state, phase: "enemy" as const, enemySeed: 7 }, actor };
}

test("the level 20 Sage leaves its Trickster’s illusion alone in the seed 7 opening", () => {
  const promotions = ["unit_fighter:ranger", "unit_guard:outrider", "unit_scout:trickster",
    "unit_class_mage:sage", "unit_acolyte:templar"];
  const chosen = promotions.map(key => key.split(":")[0]);
  const enemy = enemyFor(base, 20, { enemy: { chosen, promotions } });
  const party = defaultTicks(base);
  let state = fieldLineup({ ...base, enemySeed: 7 }, 4, party, 20, {}, party, {}, enemy);
  if (state.phase === "ally") state = endPhase(state);
  for (let i = 0; i < 3; i++) state = nextEnemyAction(state);
  const trickster = state.units.find(u => u.faction === "enemy" && u.rosterRef === scout)!;
  expect(trickster.illusion).toBeDefined();
  const next = nextEnemyAction(state);
  expect(next.units.find(u => u.id === trickster.id)?.illusion).toEqual(trickster.illusion);
  expect(next.log.slice(state.log.length).some(e =>
    e.type === "cast" && e.skill === "Flame Cross" && !e.hits.length)).toBe(false);
});

const centre = { column: 4, row: 5 };

for (const faction of ["enemy", "ally"] as const) {
  test("Flame Cross removing only an illusion owned by " + faction, () => {
    const { state, actor } = position(mage);
    const owner = state.units.find(u => u.rosterRef === scout && u.faction === faction)!;
    owner.illusion = { column: 7, row: 4 };
    const preview = previewArea(state, actor.id, "flame_cross", owner.illusion)!;
    expect(preview.hits).toHaveLength(0);
    expect(preview.result.units.find(u => u.id === owner.id)!.illusion).toBeUndefined();
    const plans = Array.from(candidates(state, actor));
    expect(plans.some(p => p.skill?.id === "flame_cross" &&
      !p.result.units.find(u => u.id === owner.id)!.illusion)).toBe(faction === "ally");
  });

  test.each([1, 2])("Sweep reducing %i rubble stacks owned by " + faction, stacks => {
    const { state, actor } = position(fighter);
    const owner = state.units.find(u => u.rosterRef === scout && u.faction === faction)!;
    state.rubble = [{ ...centre, stacks, ownerId: owner.id }];
    const preview = previewArea(state, actor.id, "sweep", centre)!;
    expect(preview.hits).toHaveLength(0);
    expect(preview.result.rubble?.[0]?.stacks ?? 0).toBe(stacks - 1);
    const plans = Array.from(candidates(state, actor));
    expect(plans.some(p => p.skill?.id === "sweep")).toBe(faction === "ally");
    expect(plans.some(p => !p.skill && (p.result.rubble?.[0]?.stacks ?? 0) < stacks)).toBe(true);
  });
}

test.each([true, false])("skill caption on the sheet and during inspection, enemy %s", enemy => {
  const { state, actor } = position(mage);
  const unit = enemy ? actor : state.units[0];
  const caption = "From this unit's side: 'you' is this unit.";
  const details = renderToStaticMarkup(<UnitDetails state={state} unit={unit} inspecting />);
  const sheet = renderToStaticMarkup(<UnitSheet back={() => {}} choice={{ active: true, enemy }} level={20}
    member={{ id: mage, unit: mage, name: "Mage", detail: "" }} />);
  const count = (html: string) => html.replaceAll("&#x27;", "'").split(caption).length - 1;
  expect(count(details)).toBe(enemy ? 1 : 0);
  expect(count(sheet)).toBe(enemy ? 2 : 0); // Tree and Skills both show descriptions.
  expect(count(renderToStaticMarkup(<UnitDetails state={state} unit={unit} inspecting={false} />))).toBe(0);
});
