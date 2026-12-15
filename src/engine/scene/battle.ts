import Phaser from "phaser";

import { attackOptions } from "../core/combat";
import { reachableTiles } from "../core/movement";
import { GRID } from "../core/placeUnits";
import { isInBattle, type BattleState, type BattleUnit } from "../core/battleState";

const tileSize = 80;
type TileHandler = (column: number, row: number) => void;

export type UnitFocus =
  | { kind: "inspect" | "shortcut"; id: string }
  | { kind: "attack"; id: string | null }
  | null;

class BattleScene extends Phaser.Scene {
  private markers = new Map<string, Phaser.GameObjects.Container>();
  private highlights?: Phaser.GameObjects.Graphics;
  private bars?: Phaser.GameObjects.Graphics;
  private ring?: Phaser.GameObjects.Arc;
  private focus: UnitFocus = null;
  private state: BattleState | null = null;

  constructor(private readonly onTile: TileHandler) {
    super("Battle");
  }

  create() {
    const board = this.add.graphics();
    for (let row = 0; row < GRID.rows; row++) {
      for (let column = 0; column < GRID.columns; column++) {
        const color = (row + column) % 2 === 0 ? 0x315457 : 0x29494e;
        board.fillStyle(color);
        board.fillRect(column * tileSize + 2, row * tileSize + 2, tileSize - 4, tileSize - 4);
      }
    }
    this.highlights = this.add.graphics();
    this.bars = this.add.graphics().setDepth(2);
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.onTile(Math.floor(pointer.x / tileSize), Math.floor(pointer.y / tileSize));
    });
    this.ring = this.add.circle(0, 0, 31).setStrokeStyle(6, 0xffdf58).setDepth(1);
    this.syncState(this.state, this.focus);
  }

  syncState(state: BattleState | null, focus: UnitFocus) {
    // React can supply the initial state before Phaser finishes booting.
    this.state = state;
    this.focus = focus;
    if (!this.ring || !this.highlights || !this.bars) return;
    this.bars.clear();
    this.highlights.clear();
    if (state?.selectedUnitId) {
      const aiming = focus?.kind === "attack" || focus?.kind === "shortcut";
      if (!aiming) {
        this.highlights.fillStyle(0x52cfad, 0.65);
        for (const { column, row } of reachableTiles(state, state.selectedUnitId)) {
          this.highlights.fillRect(column * tileSize + 3, row * tileSize + 3, tileSize - 6, tileSize - 6);
        }
      }

      const options = attackOptions(state, state.selectedUnitId);
      const impact = aiming ? options.find(option => option.aimed.id === focus.id)?.hit : null;
      for (const { aimed } of options) {
        const friendly = aimed.faction === state.phase;
        if (friendly && focus?.kind !== "attack" && aimed !== impact) continue;
        const pending = aiming && focus.id === aimed.id;
        const intercepted = aimed === impact && !pending;
        const x = aimed.column * tileSize;
        const y = aimed.row * tileSize;
        if (pending || intercepted) {
          this.highlights.fillStyle(pending ? 0xe88d31 : 0xbd2354).fillRect(x, y, tileSize, tileSize);
        }
        const outline = friendly ? 0x65e7ff : 0xff9852;
        this.highlights.lineStyle(pending ? 9 : 6, pending ? 0xfff3c2 : outline);
        this.highlights.strokeRect(x + 5, y + 5, tileSize - 10, tileSize - 10);
        if (intercepted) {
          this.bars.lineStyle(5, 0xff87b3).strokeCircle(x + 40, y + 34, 33);
        }
      }
    }
    this.ring.setVisible(false);
    for (const unit of state?.units ?? []) {
      let marker = this.markers.get(unit.id);
      if (!isInBattle(unit)) {
        marker?.setVisible(false);
        continue;
      }
      if (!marker) {
        marker = this.drawUnit(unit);
        this.markers.set(unit.id, marker);
      }
      marker.setVisible(true);
      marker.setPosition((unit.column + 0.5) * tileSize, (unit.row + 0.5) * tileSize - 6);
      this.bars.fillStyle(0x081517).fillRect(marker.x - 34, marker.y + 33, 68, 12);
      this.bars.fillStyle(0x87f89b).fillRect(marker.x - 32, marker.y + 35, 64 * unit.hp / unit.maxHp, 8);
      marker.setAlpha(unit.faction === state?.phase && unit.hasActed ? 0.35 : 1);
      if (focus?.kind === "inspect" && focus.id === unit.id) {
        this.bars.lineStyle(4, 0xb6faff).strokeCircle(marker.x, marker.y, 33);
      }
      if (state?.selectedUnitId === unit.id) {
        this.ring.setPosition(marker.x, marker.y).setVisible(true);
      }
    }
  }

  private drawUnit(unit: BattleUnit) {
    const shape = unit.faction === "ally"
      ? this.add.circle(0, 0, 31, 0x145acd).setStrokeStyle(3, 0x93caff)
      : this.add.rectangle(0, 0, 44, 44, 0xbc2438).setAngle(45).setStrokeStyle(3, 0xffadb0);

    const label = this.add.text(0, 0, shortLabel(unit.name), {
      fontFamily: "Arial, sans-serif",
      fontSize: "32px",
      fontStyle: "bold",
      color: "#ffffff",
      stroke: "#101820",
      strokeThickness: 4,
    }).setOrigin(0.5);
    if (label.width > 62) label.displayWidth = 62;
    return this.add.container(0, 0, [shape, label]);
  }
}

function shortLabel(name: string) {
  const words = name.split(/\s+/);
  if (words.length > 1) return words.map(word => word[0]).join("").slice(0, 3);
  return name.length <= 4 ? name : name.slice(0, 3);
}

export function createBattle(parent: HTMLElement, onTile: TileHandler) {
  const scene = new BattleScene(onTile);
  const game = new Phaser.Game({
    parent,
    type: Phaser.CANVAS,
    width: GRID.columns * tileSize,
    height: GRID.rows * tileSize,
    backgroundColor: "#102326",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene,
    audio: { noAudio: true },
  });
  return { game, scene };
}
