import { itemOptions, skillOptions } from "../core/skills";
import { inspectionArea } from "../core/boardReach";
import Phaser from "phaser";
import { attackOptions } from "../core/combat";
import { reachableTiles } from "../core/movement";
import { GRID } from "../core/placeUnits";
import { onBoard, type BattleState, type Tile } from "../core/battleState";
import { drawToken } from "./token";

const tileSize = 120;
const width = GRID.columns * tileSize;
const height = GRID.rows * tileSize;
type TileHandler = (column: number, row: number) => void;
type Context = CanvasRenderingContext2D;

export type UnitFocus =
  | { kind: "inspect" | "shortcut"; id: string }
  | { kind: "attack" | "skills" | "items"; id: string | null }
  | { kind: "skill" | "item"; actionId: string; id: string | null }
  | null;

function atTile(ctx: Context, tile: Tile, draw: () => void) {
  ctx.save();
  ctx.translate(tile.column * tileSize, tile.row * tileSize);
  draw();
  ctx.restore();
}

function grass(ctx: Context) {
  ctx.fillStyle = "#0d0f14";
  ctx.fillRect(0, 0, width, height);
  for (let row = 0; row < GRID.rows; row++) {
    for (let col = 0; col < GRID.columns; col++) {
      ctx.fillStyle = (col + row) % 2 ? "#2b402c" : "#2f4530";
      ctx.fillRect(col * tileSize + 2, row * tileSize + 2, tileSize - 4, tileSize - 4);
    }
  }
}

function tintTiles(ctx: Context, tiles: Tile[], color: string) {
  ctx.fillStyle = color;
  for (const tile of tiles) {
    ctx.fillRect(tile.column * tileSize + 2, tile.row * tileSize + 2, tileSize - 4, tileSize - 4);
  }
}

function markTarget(ctx: Context, friendly: boolean, skill: boolean) {
  ctx.lineWidth = 8;
  if (!friendly || skill) {
    const corners = new Path2D("M5 36V5H36 M84 5H115V36 M115 84V115H84 M36 115H5V84");
    ctx.strokeStyle = friendly ? "#7bd389" : "#ff7a63";
    ctx.stroke(corners);
    return;
  }
  ctx.strokeStyle = "#f5a524";
  ctx.setLineDash([18, 10]);
  ctx.strokeRect(5, 5, 110, 110);
  ctx.setLineDash([]);
  const badge = new Path2D("M24 2L46 42H2Z");
  ctx.fillStyle = "#f5a524";
  ctx.strokeStyle = "#1a1206";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.fill(badge);
  ctx.stroke(badge);
  ctx.lineWidth = 6;
  ctx.stroke(new Path2D("M24 15V28 M24 32V37"));
}

function shot(ctx: Context, from: Tile, to: Tile, color: string, dashed = false) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = dashed ? 7 : 10;
  ctx.lineCap = "round";
  if (dashed) ctx.setLineDash([11, 16]);
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo((from.column + .5) * tileSize, (from.row + .5) * tileSize);
  ctx.lineTo((to.column + .5) * tileSize, (to.row + .5) * tileSize);
  ctx.stroke();
  ctx.restore();
}

class BattleScene extends Phaser.Scene {
  private board?: Phaser.Textures.CanvasTexture;
  private pulse?: Phaser.GameObjects.Graphics;
  private reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private focus: UnitFocus = null;
  private state: BattleState | null = null;

  constructor(private readonly onTile: TileHandler) {
    super("Battle");
  }

  create() {
    this.board = this.textures.createCanvas("board", width, height)!;
    this.add.image(0, 0, this.board).setOrigin(0);
    this.pulse = this.add.graphics();
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.onTile(Math.floor(pointer.x / tileSize), Math.floor(pointer.y / tileSize));
    });
    this.syncState(this.state, this.focus);
  }

  update(time: number) {
    if (!this.pulse || !this.state?.selectedUnitId) return;
    this.pulse.setAlpha(this.reducedMotion.matches ? 1 : .84 + .16 * Math.sin(time / 250));
  }

  syncState(state: BattleState | null, focus: UnitFocus) {
    // React may supply the initial state before Phaser has created the texture.
    this.state = state;
    this.focus = focus;
    if (!this.board || !this.pulse) return;
    const ctx = this.board.getContext();
    this.pulse.clear();
    grass(ctx);
    if (!state) return;

    const selected = state.units.find(unit => unit.id === state.selectedUnitId);
    const skill = focus?.kind === "skill" || focus?.kind === "item";
    const aiming = skill || focus?.kind === "attack" || focus?.kind === "shortcut";
    if (selected && !aiming) {
      tintTiles(ctx, reachableTiles(state, selected.id), "rgba(74,156,240,.35)");
    }
    if (focus?.kind === "inspect" && state.units.some(unit => unit.id === focus.id && unit.faction === "enemy")) {
      const area = inspectionArea(state, focus.id);
      if (area) {
        tintTiles(ctx, area.move, "rgba(217,85,58,.22)");
        tintTiles(ctx, area.attack, "rgba(217,85,58,.50)");
      }
    }
    for (const unit of state.units.filter(onBoard)) {
      const finished = unit.faction === state.phase && unit.hasActed;
      const inspected = focus?.kind === "inspect" && unit.id === focus.id;
      atTile(ctx, unit, () => drawToken(ctx, unit, finished, inspected));
    }
    if (selected) {
      atTile(ctx, selected, () => {
        ctx.shadowColor = "#e6b85c";
        ctx.shadowBlur = 26;
        ctx.strokeStyle = "#b8862f";
        ctx.lineWidth = 8;
        ctx.strokeRect(5, 5, 110, 110);
      });
      this.pulse.lineStyle(8, 0xf4d48d).strokeRoundedRect(
        selected.column * tileSize + 5, selected.row * tileSize + 5, 110, 110, 7
      );
      const targets = focus?.kind === "item" ? itemOptions : skillOptions;
      const options = skill ? targets(state, selected.id, focus.actionId) : attackOptions(state, selected.id);
      const chosen = aiming && options.find(option => option.aimed.id === focus.id);
      for (const { aimed } of options) {
        const friendly = aimed.faction === selected.faction;
        if (friendly && !skill && focus?.kind !== "attack") continue;
        if (!skill && chosen && chosen.hit === aimed) continue;
        atTile(ctx, aimed, () => markTarget(ctx, friendly, skill));
      }
      if (chosen) {
        const { aimed, hit } = chosen;
        if (!skill || (focus.kind === "skill" && selected.skills.find(s => s.id === focus.actionId)?.effect.type === "damage")) shot(ctx, selected, hit, hit.faction === selected.faction ? "#f5a524" : "#fff");
        if (hit !== aimed) shot(ctx, hit, aimed, "rgba(255,255,255,.75)", true);
        const x = (hit.column + .5) * tileSize;
        const y = (hit.row + .5) * tileSize;
        this.pulse.lineStyle(7, 0xffffff).strokeCircle(x, y, 48);
        for (const sign of [-1, 1]) {
          this.pulse.lineBetween(x + sign * 34, y, x + sign * 60, y);
          this.pulse.lineBetween(x, y + sign * 34, x, y + sign * 60);
        }
      }
    }
    this.board.refresh();
  }
}

export function createBattle(parent: HTMLElement, onTile: TileHandler) {
  const scene = new BattleScene(onTile);
  const game = new Phaser.Game({
    parent,
    type: Phaser.CANVAS,
    width,
    height,
    backgroundColor: "#0d0f14",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene,
    audio: { noAudio: true },
  });
  return { game, scene };
}
