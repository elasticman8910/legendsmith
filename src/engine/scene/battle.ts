import Phaser from "phaser";

const tiles = 10;
const tileSize = 80;
const side = tiles * tileSize;

class BattleScene extends Phaser.Scene {
  constructor(private readonly units: DrawUnit[]) {
    super("Battle");
  }

  create() {
    const board = this.add.graphics();
    for (let row = 0; row < tiles; row++) {
      for (let column = 0; column < tiles; column++) {
        const color = (row + column) % 2 === 0 ? 0x315457 : 0x29494e;
        board.fillStyle(color);
        board.fillRect(column * tileSize + 2, row * tileSize + 2, tileSize - 4, tileSize - 4);
      }
    }
    for (const unit of this.units) this.drawUnit(unit);
  }

  private drawUnit(unit: DrawUnit) {
    const x = (unit.column + 0.5) * tileSize;
    const y = (unit.row + 0.5) * tileSize;
    if (unit.faction === "ally") {
      this.add.circle(x, y, 36, 0x145acd).setStrokeStyle(3, 0x93caff);
    } else {
      this.add.rectangle(x, y, 52, 52, 0xbc2438).setAngle(45).setStrokeStyle(3, 0xffadb0);
    }

    const label = this.add.text(x, y, shortLabel(unit.name), {
      fontFamily: "Arial, sans-serif",
      fontSize: "32px",
      fontStyle: "bold",
      color: "#ffffff",
      stroke: "#101820",
      strokeThickness: 4,
    }).setOrigin(0.5);
    if (label.width > 72) label.displayWidth = 72;
  }
}

export type DrawUnit = {
  id: string;
  name: string;
  faction: string;
  column: number;
  row: number;
};

function shortLabel(name: string) {
  const words = name.split(/\s+/);
  if (words.length > 1) return words.map(word => word[0]).join("").slice(0, 3);
  return name.length <= 4 ? name : name.slice(0, 3);
}

export function createBattle(parent: HTMLElement, units: DrawUnit[]) {
  return new Phaser.Game({
    parent,
    type: Phaser.CANVAS,
    width: side,
    height: side,
    backgroundColor: "#102326",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: new BattleScene(units),
    audio: { noAudio: true },
  });
}
