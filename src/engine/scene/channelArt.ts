import type { BattleUnit } from "../core/battleState";
import type { channelMarks } from "../core/channel";

type Context = CanvasRenderingContext2D;
type Mark = ReturnType<typeof channelMarks>[number];

function color(enemy: boolean) {
  return enemy ? "#ff6b57" : "#ffb35c";
}

function areaColor(mark: Mark) {
  return mark.skill.element === "ice" ? "#91f4ff" : color(mark.caster.faction === "enemy");
}

export function hatch(ctx: Context, mark: Mark) {
  ctx.strokeStyle = ctx.fillStyle = areaColor(mark);
  ctx.lineWidth = 7;
  ctx.strokeRect(5, 5, 110, 110);
  ctx.beginPath();
  ctx.rect(8, 8, 104, 104);
  ctx.clip();
  ctx.globalAlpha = .14;
  ctx.fillRect(0, 0, 120, 120);
  ctx.globalAlpha = .34;
  ctx.lineWidth = 15;
  ctx.beginPath();
  for (let x = 0; x <= 240; x += 42) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 120, 120);
  }
  ctx.stroke();
}

function circle(ctx: Context, radius: number) {
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, 2 * Math.PI);
}

export function clock(ctx: Context, mark: Mark, occupied: boolean) {
  ctx.translate(60, 60);
  ctx.strokeStyle = areaColor(mark);
  ctx.lineWidth = 6;
  if (mark.followed) {
    circle(ctx, 55);
    ctx.setLineDash([15, 9]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (occupied) ctx.translate(28, 21);
  circle(ctx, occupied ? 30 : 36);
  ctx.fillStyle = "#1a1e29";
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff0d9";
  ctx.font = "bold 52px system-ui";
  ctx.textAlign = "center";
  ctx.fillText(String(mark.turns), 0, 19, 54);
}

function sightMark(ctx: Context, blind: boolean, hide: boolean) {
  ctx.save();
  if (hide) {
    ctx.translate(blind ? 106 : 13, blind ? 37 : 15);
    ctx.scale(.74, .74);
  } else ctx.translate(blind ? 102 : 18, 17);
  circle(ctx, 17);
  ctx.fillStyle = "#0d101d";
  ctx.fill();
  ctx.fillStyle = blind ? "white" : "#ffea3d";
  if (blind) {
    ctx.fill(new Path2D("M-15 0Q0 -17 15 0Q0 17 -15 0M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0"), "evenodd");
    ctx.strokeStyle = "white";
    ctx.lineWidth = 5;
    ctx.stroke(new Path2D("M-11 -12L11 12"));
  } else {
    ctx.fill(new Path2D("M0 -16L5 -5L15 0L5 5L0 16L-5 5L-15 0L-5 -5Z"));
  }
  ctx.restore();
}

export function badge(ctx: Context, unit: BattleUnit, hide = false) {
  if (unit.dazzled) sightMark(ctx, false, hide);
  if (unit.blinded) sightMark(ctx, true, hide);
  if (!unit.channel && !unit.silencePhases) return;
  if (unit.channel) {
    ctx.translate(unit.dazzled ? 56 : 21, 20);
    circle(ctx, 18);
  } else {
    if (hide) {
      ctx.translate(14, unit.dazzled || unit.pinned ? 46 : 16);
      ctx.scale(.44, .44);
    } else ctx.translate(unit.dazzled ? 56 : 23, 23);
    if (unit.facing === "up") ctx.scale(.78, .78);
    circle(ctx, 28);
  }
  ctx.fillStyle = color(unit.faction === "enemy");
  ctx.strokeStyle = "#0b0c11";
  ctx.lineWidth = 5;
  ctx.fill();
  ctx.stroke();
  ctx.lineJoin = "round";
  if (unit.channel) {
    ctx.fillStyle = "#0b0c11";
    ctx.font = "900 38px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(unit.channel.remaining), 0, 2, 32);
  } else {
    ctx.stroke(new Path2D("M-16 -11H16V9H0L-9 16V9H-16Z"));
    const slash = new Path2D("M-15 -17L16 17");
    ctx.lineWidth = 11;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.stroke(slash);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#0b0c11";
    ctx.stroke(slash);
  }
}

export function origin(ctx: Context) {
  ctx.setLineDash([19, 11]);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#f6d48d";
  ctx.strokeRect(12, 12, 96, 96);
}
