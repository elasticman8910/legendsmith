import Phaser from "phaser";

const tiles = 10;
const tileSize = 80;
const side = tiles * tileSize;

class BattleScene extends Phaser.Scene {
  create() {
    const board = this.add.graphics();
    for (let row = 0; row < tiles; row++) {
      for (let column = 0; column < tiles; column++) {
        const color = (row + column) % 2 === 0 ? 0x315457 : 0x29494e;
        board.fillStyle(color);
        board.fillRect(column * tileSize + 2, row * tileSize + 2, tileSize - 4, tileSize - 4);
      }
    }
  }
}

export function createBattle(parent: HTMLElement) {
  return new Phaser.Game({
    parent,
    type: Phaser.CANVAS,
    width: side,
    height: side,
    backgroundColor: "#102326",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: BattleScene,
    audio: { noAudio: true },
  });
}
