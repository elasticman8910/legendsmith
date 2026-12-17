import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { UnitDetails } from "../components/UnitDetails";
import { prepareBattle } from "../src/translate/prepareBattle";

const unit = (id: string) => prepareBattle("the-ember-circle")!.initialState!.units.find(u => u.id === id)!;

test.each([
  ["mage", false, "Move + act", "Mage · HP 16/16", "Atk 3 · Def 1 · Mag 8 · Res 5", "Spd 5 · Move 3 · Range 1"],
  ["bandit_sorcerer", true, undefined, "Inspecting Bandit Sorcerer · HP 14/14", "Atk 3 · Def 1 · Mag 8 · Res 4", "Spd 4 · Move 3 · Range 1"],
  ["knight", false, undefined, "Knight · HP 36/36", "Atk 7 · Def 6 · Mag 0 · Res 2", "Spd 3 · Move 3 · Range 1"],
] as const)("panel for %s shows stats in order and actions only during selection", (id, inspecting, actions, heading, first, second) => {
  const html = renderToStaticMarkup(<UnitDetails unit={unit(id)} inspecting={inspecting} actions={actions} />);
  const text = html.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]*>/g, "");
  expect(text).toContain(heading + first + "\n" + second + (actions ?? ""));
  expect(html.includes('class="remaining"')).toBe(!!actions);
  expect(text).not.toContain("Lv");
});

test("status and moved text remain alongside the new stats", () => {
  const mage = { ...unit("mage"), silencePhases: 1, downCount: 1, hasMoved: true };
  const html = renderToStaticMarkup(<UnitDetails unit={mage} inspecting={false} phase="ally" actions="Can attack" />);
  for (const label of ["Moved", "Silenced: no skills this turn", "Down count 1 of 3", "next fall is death"]) {
    expect(html).toContain(label);
  }
});
