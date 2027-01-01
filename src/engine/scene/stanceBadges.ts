import type { BattleUnit } from "../core/battleState";

type Context = CanvasRenderingContext2D;

export const recoveryGreen = "#6fd08a";

export function protectionMarks(ctx: Context, unit: BattleUnit) {
  ctx.save();
  ctx.strokeStyle = "#101522";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  // Leave the upper corners free for Wait and the directional shield.
  const colors = { fire: "#ff9557", ice: "#91f4ff", lightning: "#ffea3d" };
  const count = [unit.sanctuary, unit.aegis, unit.imbue, unit.elementalShield, unit.fortifyBonus].filter(Boolean).length;
  const width = Math.min(39, 116 / count);
  let left = 2 + width / 2;
  let right = 120 - left;
  function mark(path: string, color: string, fromLeft = false) {
    ctx.save();
    ctx.translate(fromLeft ? left : right, 74);
    if (fromLeft) left += width;
    else right -= width;
    ctx.scale(width / 40, width / 40);
    const icon = new Path2D(path);
    ctx.fillStyle = color;
    ctx.fill(icon);
    ctx.stroke(icon);
    ctx.restore();
  }
  if (unit.sanctuary) mark("M0 -18L16 0L0 18L-16 0Z", "#d5adff", true);
  if (unit.aegis) mark("M0 -19L7 -6L18 0L7 6L0 19L-7 6L-18 0L-7 -6Z", "#ffe087", true);
  if (unit.fortifyBonus) mark("M-18 14V-14H-9V-5H-4V-14H4V-5H9V-14H18V14Z", "#a8d9ff");
  if (unit.elementalShield) mark("M-16 -14H16V0Q16 10 0 19Q-16 10 -16 0Z", colors[unit.elementalShield]);
  if (unit.imbue) mark("M0 -20L-3 -3L-12 -9Q-21 12 0 17Q25 13 0 -20Z", colors[unit.imbue]);
  ctx.restore();
}

export function stanceBadge(ctx: Context, unit: BattleUnit) {
  ctx.save();
  ctx.translate(unit.column === 9 ? 92 : 107, unit.row === 0 ? 26 : 4);
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, 2 * Math.PI);
  ctx.fillStyle = unit.recovery ? recoveryGreen : unit.stealth?.bonus ? "#c9c2ff" : "#cfd6e6";
  ctx.strokeStyle = "#0b0c11";
  ctx.lineWidth = 5;
  ctx.fill();
  ctx.stroke();
  ctx.lineCap = "round";
  if (unit.recovery) {
    ctx.lineWidth = 8;
    ctx.stroke(new Path2D("M-12 0H12 M0 -12V12"));
  } else if (!unit.stealth?.bonus) {
    ctx.fillStyle = "#1a2233";
    ctx.fill(new Path2D("M0 -17L14 -12V-2Q14 10 0 18Q-14 10 -14 -2V-12Z"));
  } else {
    ctx.stroke(new Path2D("M-16 0Q0 -19 16 0Q0 19 -16 0Z M-11 14L11 -14"));
  }
  ctx.restore();
}

export function crackedShield(ctx: Context, unit: BattleUnit, finished: boolean) {
  if (unit.sunderedUntil || unit.pierced) {
    ctx.save();
    // Leave the upper left check visible when the unit also has a stance.
    const checked = finished && (unit.recovery || unit.stealth?.bonus || unit.confronting || unit.shield);
    ctx.translate(17, checked || unit.channel ? 72 : 16);
    ctx.scale(.76, .76);
    ctx.fillStyle = "#ffab72";
    ctx.strokeStyle = "#19151d";
    ctx.lineWidth = 5;
    const broken = new Path2D("M-18 -16H18V2Q18 14 0 22Q-18 14 -18 2Z");
    ctx.fill(broken);
    ctx.stroke(broken);
    ctx.stroke(new Path2D("M4 -16L-6 1H5L-3 19"));
    ctx.restore();
  }
}
