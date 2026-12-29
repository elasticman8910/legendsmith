import { annotation } from "./diamondArt";
import { blinkPlan, previewRush } from "../core/pureStrikes";
import { leaps } from "../core/pounce";
import { rideImpact } from "../core/rideThrough";
import { chargeImpact, chargePlan } from "../core/charge";
import type Phaser from "phaser";
import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, Tile } from "../core/battleState";
import { damagingAims } from "../core/skills";
import { areaHits, areaTiles } from "../core/area";
import { pathPlan, type PathPlan } from "../core/spellstrike";
import type { ActionFocus } from "./battle";
import { atTile, highlightArea, markTarget, tintTiles } from "./tileArt";
import { heldByOpponent } from "../core/reachability";
import { tileCentre, tileSize } from "./projection";

type Context = CanvasRenderingContext2D;
type Aim = Extract<ActionFocus, { kind: "area" }>;

export function drawAreaAim(ctx: Context, state: BattleState, user: BattleUnit, skill: Skill, aim: Aim) {
  if (!skill.area) return;
  const path = skill.area.shape === "path";
  const targets = damagingAims(state, user, skill);
  tintTiles(ctx, targets, "rgba(255,206,118,.24)");
  if (!aim.centre) return;
  if (skill.area.shape === "rush") {
    const preview = previewRush(state, user, skill, aim.centre, aim.follow);
    if (preview) tintTiles(ctx, preview.rush.route, "rgba(255,203,97,.42)");
    return;
  }
  if (skill.area.shape === "charge" || skill.area.shape === "ride_through") {
    const ride = skill.area.shape === "ride_through" ? rideImpact(state, user, skill, aim.centre)?.ride
      : chargePlan(state, user, skill, aim.centre);
    if (ride) tintTiles(ctx, ride.route, "rgba(255,203,97,.38)");
    return;
  }
  const plan = path && pathPlan(state, user, skill, aim.centre, aim.landing);
  const tiles = plan ? plan.tiles : areaTiles(aim.centre, skill.area, user, undefined, state.units, state.rubble);
  if (skill.area.shape === "wall") {
    tintTiles(ctx, tiles, "rgba(167,143,115,.70)");
    ctx.strokeStyle = "#fee2b5";
    ctx.lineWidth = 6;
    for (const tile of tiles) atTile(ctx, tile, () => ctx.strokeRect(5,5,110,110));
  } else highlightArea(ctx, tiles, skill.element === "lightning");
  if (plan && plan.landing) markLandings(ctx, plan, state, user);
}

// Brackets and the crosshair sit above the tokens. Keep hidden bystanders unmarked.
export function drawAreaTargets(ctx: Context, pulse: Phaser.GameObjects.Graphics, state: BattleState,
  user: BattleUnit, skill: Skill, aim: Aim) {
  if (!aim.centre) {
    if (skill.area?.shape === "path" && user.weapon?.id === skill.area.charge_weapon) {
      for (const tile of damagingAims(state, user, skill)) atTile(ctx, tile, () => markTarget(ctx, false, false, true));
    }
    return;
  }
  const outline = (tile: Tile, color: string, back = false) => atTile(ctx, tile, () => {
    ctx.strokeStyle = color; ctx.lineWidth = 9;
    ctx.strokeRect(6, 6, 108, 108);
    if (back) annotation(ctx, tile, () => {
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.font = "bold 68px sans-serif";
      ctx.fillText("B", 60, 84);
    });
  });
  if (skill.area?.shape === "blink") {
    const plan = blinkPlan(state, user, skill, aim.centre, aim.landing);
    if (!plan) return;
    for (const t of plan.choices) {
      const chosen = t.column === plan.stop.column && t.row === plan.stop.row;
      outline(t, chosen ? "#ffcc54" : "#56efcc", t.back);
    }
    crosshair(pulse, plan.target);
    return;
  }
  if (skill.area?.shape === "rush") {
    const preview = previewRush(state, user, skill, aim.centre, aim.follow);
    if (!preview) return;
    for (const h of preview.hits) atTile(ctx, h.hit, () => markTarget(ctx, h.friendly, false, true));
    for (const push of preview.rush.pushes) if (!push.blocked) outline(push.to, "#56efcc");
    outline(preview.rush.stop, "#ffcc54");
    crosshair(pulse, aim.centre);
    return;
  }
  if (skill.area?.shape === "whirlwind") outline(aim.centre, "#ffcc54");
  if (skill.area?.shape === "pounce") {
    const leap = leaps(state, user).find(l => l.stop.column === aim.centre?.column && l.stop.row === aim.centre.row);
    if (!leap) return;
    atTile(ctx, leap.stop, () => {
      ctx.strokeStyle = "#ffcc54"; ctx.lineWidth = 9;
      ctx.strokeRect(6, 6, 108, 108);
    });
    const chosen = leap.targets.find(u => u.id === aim.follow) ?? leap.targets[0];
    for (const enemy of leap.targets) atTile(ctx, enemy, () => markTarget(ctx, false, false, true));
    crosshair(pulse, chosen);
    return;
  }
  if (skill.area?.shape === "charge" || skill.area?.shape === "ride_through") {
    const ride = skill.area.shape === "ride_through" ? rideImpact(state, user, skill, aim.centre)?.ride
      : chargeImpact(state, user, skill, aim.centre)?.ride;
    if (!ride) return;
    for (const target of ride.targets) atTile(ctx, target, () => markTarget(ctx, target.faction === user.faction, false, true));
    outline(ride.stop, "#ffcc54");
    const push = ride.push;
    if (push && !push.blocked) outline(push.tile, "#56efcc");
    return;
  }
  const plan = pathPlan(state, user, skill, aim.centre, aim.landing);
  const hits = areaHits(state, user, skill, aim.centre, plan ?? undefined);
  if (skill.area?.shape === "wall") {
    for (const tile of areaTiles(aim.centre, skill.area, user)) {
      const here = (u: Tile) => u.column === tile.column && u.row === tile.row;
      if (state.units.some(u => u.downed && here(u))) continue;
      const hit = hits.find(h => here(h.hit));
      const text = !hit ? "Rubble" : hit.immune ? "Immune" : hit.earthDamage === undefined
        ? "−" + hit.damage : (hit.damage-hit.earthDamage) + "+" + hit.earthDamage;
      atTile(ctx, tile, () => annotation(ctx, tile, () => {
        const y = hit ? 77 : 42;
        ctx.fillStyle = "#251d17";
        ctx.fillRect(3,y,114,39);
        ctx.fillStyle = hit?.friendly ? "#ffbe52" : "#fff1d7";
        ctx.textAlign = "center";
        ctx.font = "bold 35px sans-serif";
        ctx.fillText(text,60,y+31,108);
      }));
    }
    return;
  }
  for (const { hit, friendly, cleansed } of hits) {
    if (!hit.stealth?.hidden) atTile(ctx, hit, () => markTarget(ctx, friendly, !!cleansed, !cleansed));
  }
  crosshair(pulse, aim.centre);
}

function markLandings(ctx: Context, plan: PathPlan, state: BattleState, user: BattleUnit) {
  const tiles = plan.stoppedBy || plan.blocked ? [...plan.choices, plan.landing!] : plan.choices;
  for (const tile of tiles) atTile(ctx, tile, () => {
    const chosen = tile === plan.landing;
    ctx.strokeStyle = chosen ? "#fff3b3" : "#70e4d0";
    ctx.lineWidth = chosen ? 9 : 7;
    ctx.fillStyle = chosen ? "rgba(251,191,67,.43)" : "rgba(64,210,187,.18)";
    ctx.fillRect(6, 6, 108, 108);
    if (!chosen) ctx.setLineDash([20, 8]);
    // Leave the outer edge for the red stance mark.
    const inset = heldByOpponent(state, user, tile) ? 19 : 7;
    ctx.strokeRect(inset, inset, tileSize - 2 * inset, tileSize - 2 * inset);
    if (chosen) {
      ctx.fillStyle = "#fff3b3";
      ctx.fill(new Path2D("M60 31L89 60L60 89L31 60Z"));
    }
  });
}

export function crosshair(pulse: Phaser.GameObjects.Graphics, hit: Tile) {
  const { x, y } = tileCentre(hit);
  pulse.lineStyle(7, 0xffffff).strokeCircle(x, y, 48);
  for (const sign of [-1, 1]) {
    pulse.lineBetween(x + sign * 34, y, x + sign * 60, y);
    pulse.lineBetween(x, y + sign * 34, x, y + sign * 60);
  }
}
