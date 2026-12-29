import { renderToStaticMarkup as render } from "react-dom/server";
import { expect, test, vi } from "vitest";
import BattlePlay from "../components/BattlePlay";
import FormationScreen from "../components/FormationScreen";
import { formationTap, openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { prepareBattle } from "../src/translate/prepareBattle";
import { stories } from "../src/story/catalog";
import { choose, pendingBattle, startStory } from "../src/story/reader";
import { prepareStoryScreen } from "../src/story/storyBattle";
import { fieldParty } from "../src/story/lineupBattle";

const battle = prepareBattle("hold-the-pass")!;
const initial = battle.initialState!;

function menu(markup: string) {
  return markup.match(/<dialog[^>]*class="battle-menu"[\s\S]*?<\/dialog>/)![0];
}

test.each([undefined, "/story/the-pass-at-dusk"])("only a live battle offers Restart battle (%s)", storyHref => {
  const retry = vi.fn();
  for (const outcome of [null, "victory", "defeat"] as const) {
    const sheet = menu(render(<BattlePlay {...battle} initialState={{ ...initial, outcome }} storyHref={storyHref} retry={retry} />));
    expect(sheet.includes(">Restart battle<")).toBe(outcome === null);
    expect(sheet).not.toContain(">Restart<");
    expect(sheet).toContain(">Resume<");
    expect(sheet).toContain(">Leave battle<");
  }
  expect(retry).not.toHaveBeenCalled();
});

test.each([undefined, "/story/the-pass-at-dusk"])("placement offers only display settings, Resume and direct back (%s)", storyHref => {
  const sheet = menu(render(<FormationScreen {...battle} storyHref={storyHref} />));
  for (const text of ["Top view", "Diamonds", "Motion", "Direction pad", "Resume", storyHref ? "Story" : "Battles"]) {
    expect(sheet).toContain(text);
  }
  expect(sheet).toContain('href="' + (storyHref ?? "/battle") + '"');
  expect(sheet).not.toMatch(/Leave battle|Restart battle|Enemy reach/);
});

test.each(["easy", "standard"] as const)("story retry keeps the placed team and the untouched %s save", mode => {
  const story = stories[0];
  const now = "2026-12-19T00:00:00Z";
  const road = { ...startStory(story, now), line_index: 8 };
  const save = { ...choose(story, road, "hold", now), line_index: 6, mode };
  const before = structuredClone(save);
  const fight = pendingBattle(story, save)!;
  const screen = prepareStoryScreen(story, fight);
  const start = fieldParty(story, fight, screen.initialState!, save.party, save.party.map(m => m.character),
    save.setups, save.bag, mode);
  const formation = openFormation(start, screen.deployment);
  const selected = formationTap(formation, start.units.find(u => u.id === "hero")!);
  const placed = formationTap(selected, { column: 3, row: 8 });
  const first = startBattle(start, placed, screen.deployment)!;
  const retry = retryBattle(first, screen.deployment);
  expect(retry.playing).toBeNull();
  expect(retry.formation!.board.units).toEqual(placed.board.units);
  expect(retry.formation!.board.units.find(u => u.id === "hero")).toMatchObject({ column: 3, row: 8 });
  expect(save).toEqual(before);
});
