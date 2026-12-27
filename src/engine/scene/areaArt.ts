import type Phaser from "phaser";
import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, Tile } from "../core/battleState";
import { areaHits, areaTiles, areaCentres } from "../core/area";
import { pathPlan, pathTargets, type PathPlan } from "../core/spellstrike";
import type { ActionFocus } from "./battle";
import { atTile, highlightArea, markTarget, tintTiles } from "./tileArt";
import { heldByOpponent } from "../core/reachability";
import { tileCentre, tileSize } from "./projection";

type Context = CanvasRenderingContext2D;
type Aim = Extract<ActionFocus, { kind: "area" }>;

export function drawAreaAim(ctx: Context, state: BattleState, user: BattleUnit, skill: Skill, aim: Aim) {
  if (!skill.area) return;
  const path = skill.area.shape === "path";
  const targets = path ? pathTargets(state, user, skill) : areaCentres(user, skill);
  tintTiles(ctx, targets, "rgba(255,206,118,.24)");
  if (!aim.centre) return;
  const plan = path && pathPlan(state, user, skill, aim.centre, aim.landing);
  highlightArea(ctx, plan ? plan.tiles : areaTiles(aim.centre, skill.area, user, undefined, state.units), skill.element === "lightning");
  if (plan && plan.landing) markLandings(ctx, plan, state, user);
}

// Brackets and the crosshair sit above the tokens. Keep hidden bystanders unmarked.
export function drawAreaTargets(ctx: Context, pulse: Phaser.GameObjects.Graphics, state: BattleState,
  user: BattleUnit, skill: Skill, aim: Aim) {
  if (!aim.centre) {
    if (skill.area?.shape === "path" && user.weapon?.id === skill.area.charge_weapon) {
      for (const tile of pathTargets(state, user, skill)) atTile(ctx, tile, () => markTarget(ctx, false, false, true));
    }
    return;
  }
  const plan = pathPlan(state, user, skill, aim.centre, aim.landing);
  for (const { hit, friendly, cleansed } of areaHits(state, user, skill, aim.centre, plan ?? undefined)) {
    if (!hit.stealth?.hidden) atTile(ctx, hit, () => markTarget(ctx, friendly, !!cleansed, !cleansed));
  }
  crosshair(pulse, aim.centre);
}

function markLandings(ctx: Context, plan: PathPlan, state: BattleState, user: BattleUnit) {
  const tiles = plan.stoppedBy ? [...plan.choices, plan.landing!] : plan.choices;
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
