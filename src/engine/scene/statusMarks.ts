import type { BattleUnit, BattleState } from "../core/battleState";
import { hasHide } from "../core/beasts";
import { badge } from "./channelArt";

export type Side = "left" | "right" | "top";

export function statusMarks(ctx: CanvasRenderingContext2D, unit: BattleUnit, state: BattleState,
  marks: string[] | undefined, opacity: number, mark: (side: Side, draw: () => void) => void) {
  if (unit.downed && state.units.some(u => u.vigil === unit.id)) mark("left", () => {
    const star = new Path2D("M24 0L31 16L48 23L31 30L24 46L17 30L0 23L17 16Z");
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#161328";
    ctx.fillStyle = "#ffe590";
    ctx.stroke(star);
    ctx.fill(star);
  });
  const linked = unit.lifelink || state.units.some(u => u.lifelink === unit.id);
  if (linked || unit.haste) {
    // Keep the centre letters and HP bar clear.
    for (const x of [17, 103]) {
      if (x === 17 ? !linked : !unit.haste) continue;
      mark(x === 17 ? "left" : "right", () => {
        ctx.translate(x, 71);
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, 2 * Math.PI);
        ctx.fillStyle = "#111629";
        ctx.fill();
        ctx.strokeStyle = x === 17 ? "#70f5d3" : "#ffd577";
        ctx.lineWidth = 5;
        if (x === 17) {
          for (const dx of [-6, 6]) {
            ctx.beginPath();
            ctx.arc(dx, 0, 8, 0, 2 * Math.PI);
            ctx.stroke();
          }
        } else ctx.stroke(new Path2D("M-10 10L0 1L10 10 M-10 0L0 -9L10 0"));
      });
    }
  }
  if (unit.hexedUntil && !unit.downed) mark(linked ? "right" : "left", () => {
    const x = linked ? 103 : 17;
    ctx.beginPath();
    ctx.arc(x, 71, 18, 0, 2 * Math.PI);
    ctx.fillStyle = "#2a173f";
    ctx.fill();
    ctx.strokeStyle = "#e3aeff";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#f7daff";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("H", x, 81);
  });
  if (unit.weakened && !unit.downed) mark("left", () => {
    ctx.fillStyle = "#381b42";
    ctx.beginPath();
    ctx.arc(22, 82, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f7afff";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("↓", 22, 90);
  });
  if (unit.bleed && !unit.downed) mark("right", () => {
    const drop = new Path2D("M98 39Q78 62 78 74A20 20 0 0 0 118 74Q118 62 98 39Z");
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#280e1b";
    ctx.fillStyle = "#ca1336";
    ctx.stroke(drop);
    ctx.fill(drop);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 33px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(unit.bleed), 98, 86);
  });
  if (hasHide(unit) && !unit.downed) mark("top", () => {
    ctx.fillStyle = "#042a2e";
    ctx.strokeStyle = "#8cf6db";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(28, 1, 64, 30, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#baffed";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Hide", 60, 25, 59);
  });
  if (unit.ward && !unit.downed) mark("right", () => {
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#14172a";
    ctx.fillStyle = "#ffe78e";
    const ward = new Path2D("M79 5L116 5L113 30L98 44L82 30Z");
    ctx.stroke(ward);
    ctx.fill(ward);
    ctx.fillStyle = "#332336";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("W", 98, 30);
  });
  if (unit.pinned) mark("left", () => {
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#131620";
    if (hasHide(unit)) ctx.scale(.63, .75);
    const pin = new Path2D("M7 10H39L32 30L23 44L14 30Z");
    ctx.fillStyle = "#99e2ff";
    ctx.stroke(pin);
    ctx.fill(pin);
  });
  if (marks?.includes(unit.id)) mark("right", () => {
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#131620";
    const arrows = new Path2D("M76 10L88 10L100 24L88 38H76L88 24Z M94 10H106L118 24L106 38H94L106 24Z");
    ctx.fillStyle = "#ffce72";
    ctx.stroke(arrows);
    ctx.fill(arrows);
  });
  if (unit.challenged && !unit.downed) mark("top", () => {
    ctx.fillStyle = "#341e27";
    ctx.fillRect(1, 1, 118, 30);
    ctx.fillStyle = "#ffce72";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Challenged", 60, 24, 115);
  });
  if (unit.dazzled || unit.channel || unit.silencePhases) mark("left", () => {
    ctx.globalAlpha = opacity;
    badge(ctx, unit, hasHide(unit));
  });
}
