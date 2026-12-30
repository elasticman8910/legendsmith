import { placeBeasts, revealHidden } from "./beasts";
import { syncHorses } from "./riding";
import { quicken } from "./support";
import { faceOpponents } from "./facing";
import { openingSide, type BattleState, type Tile } from "./battleState";
import type { BattleConfig } from "../../translate/battleConfig";
import { GRID } from "./placeUnits";

type Deployment = BattleConfig["deployment"];

export function deploymentZone(count: number, deployment?: Deployment) {
  const [left, right] = deployment?.columns ?? (count > 12 ? [0, GRID.columns - 1] : [2, 7]);
  const [top, bottom] = deployment?.rows ?? [GRID.rows - 2, GRID.rows - 1];
  const zone: Tile[] = [];
  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) zone.push({ column, row });
  }
  return zone;
}

function same(a: Tile, b: Tile) {
  return a.column === b.column && a.row === b.row;
}

export type Formation = {
  board: BattleState;
  zone: Tile[];
  inspected: string | null;
  ambush: boolean;
};

export function openFormation(initial: BattleState, deployment?: Deployment): Formation {
  const allies = initial.units.filter(u => !u.companion && u.faction === "ally");
  const zone = deploymentZone(allies.length, deployment);
  const ambush = deployment?.ambush ?? false;
  const visible = ambush ? allies : initial.units.filter(u => !u.companion);
  // Preserve ordinary placement whenever it fits. Compact bottom-up otherwise.
  const fits = allies.every(u => zone.some(t => same(t, u)));
  const units = fits ? visible : visible.map(u => {
    if (u.faction !== "ally") return u;
    const width = zone.at(-1)!.column - zone[0].column + 1;
    const index = allies.indexOf(u);
    const line = Math.floor(index / width);
    const size = Math.min(width, allies.length - line * width);
    return { ...u, column: zone[0].column + Math.floor((width - size) / 2) + index % width,
      row: zone.at(-1)!.row - line };
  });
  // The redacted board crosses the server boundary. Hide the order until reveal.
  const board = { ...initial, units: faceOpponents(units), selectedUnitId: null };
  return { board: ambush ? { ...board, phase: "ally", firstMover: "ally" } : board,
    zone, inspected: null, ambush };
}

export function formationTap(formation: Formation, tile: Tile): Formation {
  const { board, zone } = formation;
  const selected = board.units.find(u => u.id === board.selectedUnitId);
  const target = board.units.find(u => same(u, tile));
  function update(selectedUnitId: string | null, inspected: string | null = null, units = board.units) {
    return { ...formation, inspected, board: { ...board, units, selectedUnitId } };
  }
  if (target?.faction === "enemy") return update(null, formation.ambush ? null : target.id);
  if (!zone.some(t => same(t, tile)) || selected === target) return update(null);
  if (!selected) return update(target?.id ?? null);
  const units = board.units.map(u => {
    if (u === selected) return { ...u, row: tile.row, column: tile.column };
    if (u === target) return { ...u, row: selected.row, column: selected.column };
    return u;
  });
  return update(null, null, faceOpponents(units));
}

// Only ally coordinates cross into the pristine turn-one state.
export function startBattle(initial: BattleState, formation: Formation, deployment?: Deployment): BattleState | null {
  const allies = initial.units.filter(u => !u.companion && u.faction === "ally");
  const positions = formation.board.units.filter(u => !u.companion && u.faction === "ally");
  if (!allies.length || positions.length !== allies.length) return null;
  const zone = deploymentZone(allies.length, deployment);
  const occupied = initial.units.filter(u => u.faction === "enemy");
  if (!occupied.length) return null;
  for (const ally of allies) {
    const position = positions.find(u => u.id === ally.id);
    if (!position || !zone.some(t => same(t, position)) || occupied.some(u => same(u, position))) return null;
    occupied.push(position);
  }
  const units = initial.units.map(u => {
    if (u.companion || u.faction === "enemy") return u;
    const { column, row } = positions.find(p => p.id === u.id)!;
    return { ...u, column, row };
  });
  const firstMover = formation.ambush ? openingSide(units) : initial.firstMover;
  const placed = placeBeasts(syncHorses({ ...initial, units, firstMover, phase: firstMover, selectedUnitId: null }));
  return placed && revealHidden(quicken({ ...placed, units: faceOpponents(placed.units) }));
}

export function retryBattle(start: BattleState, deployment?: Deployment) {
  return deployment?.ambush ? { playing: start, formation: null }
    : { playing: null, formation: openFormation(start, deployment) };
}
