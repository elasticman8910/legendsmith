import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ChannelInfo } from "../components/ChannelPanels";
import { Instructions } from "../components/FormationScreen";
import { DownPanel } from "../components/BattleSkills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { beginChannel, channelMarks } from "../src/engine/core/channel";
import { endPhase, openingSide, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { silence } from "../src/engine/core/status";
import { useSkill } from "../src/engine/core/skills";
import { undoMove } from "../src/engine/core/movement";
import { summarizeBattle } from "../src/translate/battleSummary";

const setup = (id: string) => prepareBattle(id)!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
type Side = BattleState["phase"];

test.each([
  ["bandit-ambush", 6.50, 4.00],
  ["hold-the-pass", 5.33, 4.67],
  ["protect-the-villager", 4.00, 3.50],
  ["slay-the-brute", 11.75, 10.20],
  ["the-rearguard", 5.33, 4.33],
  ["the-burning-ford", 5.25, 4.33],
  ["the-ember-circle", 5.25, 4.40],
  ["the-night-riders", 5.33, 8.40],
] as const)("%s uses average speed across the starting roster", (id, allies, enemies) => {
  const state = setup(id);
  for (const side of ["ally", "enemy"]) {
    const team = state.units.filter(u => u.faction === side);
    const speed = team.reduce((sum, u) => sum + u.stats.speed, 0) / team.length;
    expect(speed).toBeCloseTo(side === "ally" ? allies : enemies, 2);
  }
  const expected = allies >= enemies ? "ally" : "enemy";
  expect(state).toMatchObject({ phase: expected, firstMover: expected, turn: 1 });
});

test("ties favor the player even with more enemies, and casualties cannot reverse the order", () => {
  const state = setup("bandit-ambush");
  const hero = unit(state, "hero");
  hero.stats.speed = 1;
  expect(openingSide(state.units)).toBe("ally"); // (1 + 7) / 2 vs (4 + 4 + 4) / 3
  unit(state, "archer").defeated = true;
  expect(openingSide(state.units.filter(u => !u.defeated))).toBe("enemy");
  expect(endPhase(endPhase(state))).toMatchObject({ phase: "ally", firstMover: "ally", turn: 2 });
});

test.each(["ally", "enemy"] as const)("%s opens after formation, ambush reveal and retry", side => {
  const initial = setup(side === "ally" ? "hold-the-pass" : "the-night-riders");
  const normal = openFormation(initial);
  const line = side === "ally" ? "You move first." : "The enemy moves first.";
  expect(renderToStaticMarkup(<Instructions formation={normal} />)).toContain(line);
  const hidden = openFormation(initial, { ambush: true });
  expect(renderToStaticMarkup(<Instructions formation={hidden} />)).not.toMatch(/moves? first/);
  const revealed = { ...hidden.board, units: initial.units };
  const start = startBattle(revealed, hidden, { ambush: true })!;
  expect(start).toEqual(initial);
  expect(retryBattle(start, { ambush: true }).playing).toEqual(initial);
  expect(retryBattle(start).formation).toEqual(normal);
});

// Exercise the same casters and interceptors on both sides of the turn boundary.
function phase(firstMover: Side, side: Side) {
  const state = setup("the-ember-circle");
  const initial = { ...state, phase: firstMover, firstMover };
  return side === firstMover ? initial : endPhase(initial);
}

for (const first of ["ally", "enemy"] as const) {
  test(first + " first: survival waits for both phases, with death at the deadline taking priority", () => {
    let s = phase(first, first);
    s.objectives = { ...s.objectives, win: [{ type: "survive_turns", turns: 2 }] };
    s = endPhase(endPhase(s));
    expect(s).toMatchObject({ turn: 2, outcome: null, phase: first });
    s = endPhase(s);
    expect(s).toMatchObject({ turn: 2, outcome: null });
    const win = endPhase(s);
    expect(win).toMatchObject({ outcome: "victory", turn: 2 });
    expect(summarizeBattle(win)).toMatchObject({ ok: true, summary: { turns: 2 } });
    if (s.phase === "ally") {
      Object.assign(unit(s, "hero"), { hp: 0, downed: true, downCount: 1 });
      expect(endPhase(s)).toMatchObject({ turn: 2, outcome: "defeat" });
    }
  });

  test(first + " first: channel undo closes at ally phase end", () => {
    const s = selectUnit(phase(first, "ally"), "mage");
    unit(s, "mage").skills.find(k => k.id === "firestorm")!.channel = { turns: 2 };
    const started = beginChannel(s, "mage", "firestorm", { kind: "unit", unitId: "hero" });
    expect(undoMove(started)).toEqual(s);
    const away = endPhase(started);
    expect(undoMove(away)).toBe(away);
    const back = selectUnit(endPhase(away), "mage");
    expect(unit(back, "mage").channel?.remaining).toBe(1);
    expect(undoMove(back)).toBe(back);
  });

  test(first + " first: a friendly interception stays silenced through the next ally phase", () => {
    const s = selectUnit(phase(first, "ally"), "archer");
    Object.assign(unit(s, "grunt_1"), { column: 5, row: 5 });
    Object.assign(unit(s, "knight"), { column: 5, row: 6 });
    const hit = useSkill(s, "silencing_shot", "grunt_1");
    expect(unit(hit, "knight").silencePhases).toBe(2);
    expect(unit(hit, "grunt_1").silencePhases).toBeUndefined();
    const enemy = endPhase(hit);
    expect(unit(enemy, "knight").silencePhases).toBe(1);
    const ally = endPhase(enemy);
    expect(unit(ally, "knight").silencePhases).toBe(1);
    expect(unit(endPhase(ally), "knight").silencePhases).toBeUndefined();
  });

  for (const side of ["ally", "enemy"] as const) {
    const caster = side === "ally" ? "mage" : "bandit_sorcerer";
    const source = side === "ally" ? "shooter" : "archer";
    const context = first + " first, " + side + " unit";
    test(context + ": cooldowns, falls and silence count own phases only", () => {
      const s = phase(first, side === "ally" ? "enemy" : "ally");
      const fallen = side === "ally" ? "knight" : "grunt_1";
      Object.assign(unit(s, fallen), { hp: 0, downed: true, downCount: 2 });
      const hit = silence(s, source, caster);
      const own = endPhase(hit);
      expect(unit(own, caster).silencePhases).toBe(1);
      expect(unit(own, fallen).downCount).toBe(2);
      const away = endPhase(own);
      expect(unit(away, caster).silencePhases).toBeUndefined();
      expect(unit(away, fallen).downCount).toBe(1);
      const deadline = renderToStaticMarkup(<DownPanel unit={unit(away, fallen)} state={away} />);
      expect(deadline).toContain("turn " + (own.turn + 1) + " ends");
      expect(unit(endPhase(endPhase(away)), fallen).defeated).toBe(true);

      const used = phase(first, side);
      unit(used, caster).cooldowns.firestorm = 1;
      const other = endPhase(used);
      expect(unit(other, caster).cooldowns.firestorm).toBe(1);
      const second = endPhase(other);
      expect(second.turn).toBe(2);
      expect(unit(second, caster).cooldowns.firestorm).toBe(0);
      const third = endPhase(endPhase(second));
      expect(third.turn).toBe(3);
      expect(unit(third, caster).cooldowns.firestorm).toBeUndefined();
    });

    test.each([1, 2])(context + ": %i-phase spell displays and resolves on the same turn", duration => {
      const start = phase(first, side);
      unit(start, caster).skills.find(k => k.id === "firestorm")!.channel = { turns: duration };
      let s = beginChannel(selectUnit(start, caster), caster, "firestorm", { kind: "unit", unitId: caster });
      const expected = "Goes off at the start of " + (side === "ally" ? "your" : "enemy") + " turn " + (duration + 1);
      for (let i = 0; i < 2 * duration; i++) {
        const mark = channelMarks(s)[0];
        expect(renderToStaticMarkup(<ChannelInfo state={s} mark={mark} />)).toContain(expected);
        expect(s.log.some(event => event.type === "cast")).toBe(false);
        s = endPhase(s);
      }
      expect(s).toMatchObject({ phase: side, turn: duration + 1 });
      expect(s.log.at(-1)).toMatchObject({ type: "cast", released: true, turn: duration + 1 });
    });
  }
}
