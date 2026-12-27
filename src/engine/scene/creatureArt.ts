import type { BattleUnit, BattleState, Tile } from "../core/battleState";
import { boulder } from "./rubbleArt";
import { creatures, ownerOf, type Element } from "../core/creatures";
import { tilesWithin } from "../core/area";
import { atTile, tintTiles } from "./tileArt";

type Context = CanvasRenderingContext2D;

export function drawLeash(ctx: Context, state: BattleState, selected: BattleUnit) {
  const owner = ownerOf(state, selected)!;
  const bond = creatures(state, owner.id)[0]?.creature;
  const effect = owner.skills.find(s => s.effect.type === "summon")?.effect;
  const radius = owner.form?.leash ?? bond?.leash ?? (effect?.type === "summon" ? effect.leash : 0);
  if (!radius) return;
  const area = tilesWithin(owner, radius);
  tintTiles(ctx, area, "rgba(91,238,205,.19)");
  ctx.strokeStyle = "rgba(139,255,223,.8)";
  ctx.lineWidth = 5;
  const outside = (tile: Tile) => !area.some(t => t.column === tile.column && t.row === tile.row);
  for (const tile of area) atTile(ctx, tile, () => {
    const { column, row } = tile;
    ctx.beginPath();
    if (outside({column,row:row-1})) { ctx.moveTo(0,3); ctx.lineTo(120,3); }
    if (outside({column,row:row+1})) { ctx.moveTo(0,117); ctx.lineTo(120,117); }
    if (outside({column:column-1,row})) { ctx.moveTo(3,0); ctx.lineTo(3,120); }
    if (outside({column:column+1,row})) { ctx.moveTo(117,0); ctx.lineTo(117,120); }
    ctx.stroke();
  });
}

export function drawElement(ctx: Context, element: Element) {
  ctx.save();
  ctx.lineJoin = "round";
  if (element === "earth") {
    ctx.translate(14, 1);
    ctx.scale(.77, .77);
    boulder(ctx, true);
  } else if (element === "lightning") {
    const bolt = new Path2D("M61 16H87L67 42H83L40 85L51 56H36Z");
    ctx.strokeStyle = "#261c14";
    ctx.lineWidth = 8;
    ctx.stroke(bolt);
    ctx.fillStyle = "#ffed43";
    ctx.fill(bolt);
  } else if (element === "fire") {
    const flame = new Path2D("M58 16Q80 32 71 45L80 38C100 78 44 94 37 61Q34 50 47 36L48 49Q64 35 58 16Z");
    ctx.strokeStyle = "#402134";
    ctx.lineWidth = 7;
    ctx.stroke(flame);
    ctx.fillStyle = "#ff8846";
    ctx.fill(flame);
    ctx.fillStyle = "#fff5af";
    ctx.fill(new Path2D("M60 46Q58 54 51 61C46 79 82 78 60 46Z"));
  } else {
    ctx.translate(60,49);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI/3);
      ctx.moveTo(0,0); ctx.lineTo(0,-30);
      ctx.moveTo(-10,-24); ctx.lineTo(0,-15); ctx.lineTo(10,-24);
    }
    ctx.strokeStyle = "#093564";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = "#deffff";
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  ctx.restore();
}
