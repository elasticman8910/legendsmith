import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { screenBattle } from "../components/screenBattle";
import { revealAmbush } from "../app/battle/reveal";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { prepareBattle } from "../src/translate/prepareBattle";
import { deploymentZone, formationTap, openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { inspectionArea } from "../src/engine/core/boardReach";

const normal = prepareBattle("hold-the-pass")!.initialState!;
const ambush = prepareBattle("bandit-ambush")!;
const tile = (column: number, row: number) => ({ column, row });
const hero = tile(3, 9);
const knight = tile(4, 9);
const empty = tile(2, 8);
const rectangle = { columns: [0, 1], rows: [4, 5] } as const;

test("1.1 without deployment still loads, deployment requires 1.2", () => {
  const { deployment, ...old } = { ...skirmish, schema_version: "1.1" };
  expect(validateBattleConfig(old).ok).toBe(true);
  expect(validateBattleConfig({ ...old, deployment }).ok).toBe(false);
});

test.each([undefined, {}, rectangle, { ambush: true }, { ...rectangle, ambush: true }])(
  "valid deployment %j", deployment => {
    const result = validateBattleConfig({ ...skirmish, deployment });
    if (!result.ok) throw Error(result.errors.join());
    const f = openFormation(ambush.initialState!, result.config.deployment);
    expect(f.ambush).toBe(!!result.config.deployment?.ambush);
    if (result.config.deployment?.columns) {
      expect(f.zone).toEqual([tile(0,4),tile(1,4),tile(0,5),tile(1,5)]);
    } else {
      expect(f.zone).toHaveLength(12);
      expect(f.zone[0]).toEqual(tile(2,8));
      expect(f.zone.at(-1)).toEqual(tile(7,9));
    }
    expect(startBattle(ambush.initialState!, f, result.config.deployment)).not.toBeNull();
  },
);

test.each([
  { columns: [0,0], rows:[2,2] }, { columns: [-1,7], rows:[3,5] },
  { columns: [0,10], rows:[3,5] }, { columns:[0,2], rows:[9,10] },
  { columns:[2,0], rows:[3,4] }, { columns:[0,2], rows:[0.5,4] },
  { columns:[0,2] }, { rows:[1,2] }, { ...rectangle, ambush:"yes" },
  { columns:[2,3], rows:[0,1], ambush:true },
])("rejects invalid deployment %j", deployment => {
  const result = validateBattleConfig({ ...skirmish, deployment });
  if (result.ok) throw Error("Invalid zone accepted");
  expect(result.errors.join()).toContain("deployment");
});

test("12 uses six columns, 13 widens to ten columns", () => {
  expect(deploymentZone(12)).toHaveLength(12);
  const expanded = deploymentZone(13);
  expect(expanded).toHaveLength(20);
  expect(expanded[0]).toEqual(tile(0,8));
  expect(expanded.at(-1)).toEqual(tile(9,9));
});

test("reset, empty placement, swap, repeat tap and outside taps never mutate the starting board", () => {
  const fresh = openFormation(normal);
  const snapshot = structuredClone(fresh);
  const selected = formationTap(fresh,hero);
  expect(formationTap(selected,hero)).toEqual(fresh);
  expect(formationTap(selected,tile(2,7))).toEqual(fresh);
  const moved = formationTap(selected,empty);
  expect(moved.board.selectedUnitId).toBeNull();
  expect(moved.board.units[0]).toMatchObject(empty);
  const swapped = formationTap(formationTap(moved, empty), knight);
  expect(swapped.board.selectedUnitId).toBeNull();
  expect(swapped.board.units[0]).toMatchObject(knight);
  expect(swapped.board.units[1]).toMatchObject(empty);
  expect(openFormation(normal)).toEqual(snapshot);
  expect(fresh).toEqual(snapshot);
});

test("a second empty tile after placement leaves every unit in place and nothing selected", () => {
  const moved = formationTap(formationTap(openFormation(normal), hero), empty);
  const next = formationTap(moved, tile(3, 8));
  expect(next.board.selectedUnitId).toBeNull();
  expect(next.board.units).toEqual(moved.board.units);
});

test("tapping another ally after placement selects it without swapping", () => {
  const moved = formationTap(formationTap(openFormation(normal), hero), empty);
  const next = formationTap(moved, knight);
  expect(next.board.selectedUnitId).toBe("knight");
  expect(next.board.units).toEqual(moved.board.units);
});

test("an occupied enemy tile inspects the enemy without moving either side", () => {
  const f = formationTap(formationTap(openFormation(normal),hero),tile(2,0));
  expect(f.inspected).toBe("grunt_1");
  expect(f.board).toEqual(normal);
  expect(inspectionArea(f.board,f.inspected!)?.move.length).toBeGreaterThan(0);
});

test("formation changes only allied positions, with no turn costs", () => {
  const f = formationTap(formationTap(openFormation(normal),hero),empty);
  const state = startBattle(normal,f)!;
  expect(state).toMatchObject({turn:1,phase:"ally",selectedUnitId:null,log:[]});
  expect(state.units[0]).toMatchObject(empty);
  expect(state.units.slice(1)).toEqual(normal.units.slice(1));
  for (const u of state.units) {
    expect(u).toMatchObject({hp:u.maxHp,cooldowns:{},downCount:3,hasMoved:false,hasAttacked:false,hasActed:false});
  }
});

test.each([knight,tile(3,7),tile(2,0),tile(2.5,8)])("rejects illegal formation at %j", position => {
  const f = structuredClone(openFormation(normal));
  Object.assign(f.board.units[0],position);
  f.zone.push(position);
  expect(startBattle(normal,f)).toBeNull();
});

test("refuses missing and duplicated units", () => {
  const f = structuredClone(openFormation(normal));
  f.board.units.shift();
  expect(startBattle(normal,f)).toBeNull();
  f.board.units.push({...f.board.units[0], ...empty});
  expect(startBattle(normal,f)).toBeNull();
});

test("ambush screen has no hidden roster, positions, or inspection, and start reveals exactly the original roster", async () => {
  const props = screenBattle("bandit-ambush",ambush);
  expect(JSON.stringify(props)).not.toContain("grunt_1");
  expect(props.initialState!.units.every(u => u.faction === "ally")).toBe(true);
  const f = openFormation(props.initialState!,props.deployment);
  expect(formationTap(f,tile(3,0))).toEqual(formationTap(f,tile(0,0)));
  expect(formationTap(f,tile(3,0)).inspected).toBeNull();
  expect(inspectionArea(f.board,"grunt_1")).toBeNull();
  const units = await revealAmbush("bandit-ambush");
  expect(startBattle({...props.initialState!, units}, f, props.deployment)).toEqual(ambush.initialState);
});

test.each(["hold-the-pass","bandit-ambush"])("%s retry retains placement, fresh entry resets it", id => {
  const {initialState, deployment} = prepareBattle(id)!;
  const fresh = openFormation(initialState!,deployment);
  const placed = formationTap(formationTap(fresh,initialState!.units[0]),empty);
  const start = startBattle(initialState!,placed,deployment)!;
  const retry = retryBattle(start,deployment);
  if (id === "bandit-ambush") {
    expect(retry.formation).toBeNull();
    expect(retry.playing).toEqual(start);
  } else {
    expect(retry.playing).toBeNull();
    expect(retry.formation?.board).toEqual(start);
  }
  expect(start.units[0]).toMatchObject(empty);
  expect(openFormation(initialState!,deployment)).toEqual(fresh);
  expect(fresh.board.units[0]).not.toMatchObject(empty);
});

test.each([7, 12, 13, 20])("a team of %i fits the default formation", count => {
  const allies = Array.from({length: count}, (_, i) => ({
    ...normal.units[0], id: String(i), column: i % 10, row: 9 - Math.floor(i / 10),
  }));
  const initial = {...normal, units: [...allies, ...normal.units.filter(u => u.faction === "enemy")]};
  const f = openFormation(initial);
  expect(startBattle(initial, f)).not.toBeNull();
  expect(f.zone).toHaveLength(count > 12 ? 20 : 12);
});
