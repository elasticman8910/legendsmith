import type { BattleUnit } from "../core/battleState";
import { checkBadge } from "./token";
import { iceMarks } from "./iceArt";
import { crackedShield, protectionMarks, stanceBadge } from "./stanceBadges";

export function spriteMarks(ctx: CanvasRenderingContext2D, unit: BattleUnit, finished: boolean, preview: boolean) {
  if (unit.downed) {
    if (unit.downCount !== undefined) {
      ctx.fillStyle = "#07080b";
      ctx.fillRect(10, 108, 100, 18);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < unit.downCount ? "#ff6b57" : "#25242d";
        ctx.fillRect(12 + i * 33, 110, 30, 14);
      }
    }
    return;
  }
  ctx.save();
  ctx.translate(0,17);
  iceMarks(ctx,unit);
  if (unit.sanctuary || unit.fortifyBonus || unit.aegis || unit.elementalShield || unit.imbue) {
    protectionMarks(ctx,unit);
  }
  ctx.restore();
  ctx.save();
  ctx.translate(-22,-30);
  crackedShield(ctx,unit,finished);
  ctx.restore();
  if (unit.recovery || unit.stealth?.bonus || unit.confronting || unit.shield || preview) {
    ctx.save();
    ctx.translate(18,-46);
    ctx.scale(.85,.85);
    stanceBadge(ctx,unit);
    if (unit.confronting && unit.recovery) {
      ctx.translate(-80,0);
      stanceBadge(ctx,{ ...unit, recovery: undefined });
    }
    ctx.restore();
  }
  const hp = unit.hp / unit.maxHp;
  ctx.fillStyle = "#07080b";
  ctx.fillRect(12,110,96,15);
  ctx.fillStyle = hp <= .25 ? "#f0b24a" : "#7bd389";
  ctx.fillRect(14,112,hp * 92,11);
  if (finished) {
    ctx.save();
    ctx.translate(12,117);
    ctx.scale(.72,.72);
    ctx.translate(-96,-24);
    checkBadge(ctx);
    ctx.restore();
  }
}
