import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { AreaHits } from "../components/AreaHits";
import { castArea, previewArea } from "../src/engine/core/area";
import { selectUnit, type BattleState } from "../src/engine/core/battleState";
import { prepareBattle } from "../src/translate/prepareBattle";

const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const centre = { column: 4, row: 3 };
function setup() {
  const s = selectUnit(prepareBattle("the-proving-ground")!.initialState!, "fighter");
  Object.assign(unit(s, "fighter"), { column: 4, row: 4 });
  Object.assign(unit(s, "scout"), { column: 3, row: 3 });
  Object.assign(unit(s, "enemy_guard"), centre, { facing: "down", shield: { fraction: .5, priorFacing: "up" } });
  Object.assign(unit(s, "enemy_scout"), { column: 5, row: 3 });
  return s;
}
function rows(s: BattleState) {
  const preview = previewArea(s, "fighter", "sweep", centre)!;
  return renderToStaticMarkup(<AreaHits preview={preview} />).split('class="hit-row"').slice(1);
}

test("Sweep shows shielded damage, ordered enemy badges then amber allies, matching resolution", () => {
  const s = setup();
  const list = rows(s);
  const after = castArea(s, "fighter", "sweep", centre);
  expect(list).toHaveLength(3);
  expect(list[0]).toContain("60 → 56<strong>−4");
  expect(list[0]).toContain(">GU<");
  expect(list[0]).toContain("Enemy Guard");
  expect(list[1]).toContain("Enemy Scout");
  expect(list[2]).toContain('class="own-hit">Scout (yours)');
  for (const [i, id] of ["enemy_guard", "enemy_scout", "scout"].entries()) {
    const before = unit(s, id).hp;
    const hp = unit(after, id).hp;
    expect(list[i]).toContain(before + " → " + hp + "<strong>−" + (before - hp));
    expect(list[i]).toContain('class="damage-bar"');
  }
});

test.each([["downed", "Downed"], ["fainted", "Fainted"], ["death", "Defeated"]] as const)(
  "a lethal hit in %s shows zero and the rule's label", (defeat_rule, word) => {
    const s = setup();
    unit(s, "enemy_guard").hp = 2;
    expect(rows({ ...s, rules: { ...s.rules, defeat_rule } })[0]).toContain("2 → 0 " + word + "<strong>−4");
  });

test("empty previews omit the list and channels describe the current occupants", () => {
  const s = selectUnit(prepareBattle("the-ember-circle")!.initialState!, "mage");
  const user = unit(s, "mage");
  const empty = previewArea(s, user.id, "flame_cross", { column: 6, row: 5 })!;
  expect(renderToStaticMarkup(<AreaHits preview={empty} />)).toBe("");
  const channel = previewArea(s, user.id, "firestorm", user)!;
  const html = renderToStaticMarkup(<AreaHits preview={channel} />);
  expect(html).toContain("Standing in the area now");
  for (const h of channel.hits) expect(html).toContain(h.hit.hp + " → " + h.targetHpAfter);
});
