import { castingMoves } from "../core/actionReach";
import type { Facing } from "../core/facing";
import { markTarget, shieldFront, shieldArrows, tintTiles, highlightArea, atTile, drawNotch, drawRoute, tileSize } from "./tileArt";
import { areaHits, areaTiles, areaCentres } from "../core/area";
import { itemOptions, skillOptions } from "../core/skills";
import { inspectionArea } from "../core/boardReach";
import Phaser from "phaser";
import { attackOptions } from "../core/combat";
import { reachableTiles } from "../core/movement";
import { GRID } from "../core/placeUnits";
import { onBoard, type BattleState, type CastEvent, type Tile } from "../core/battleState";
import { channelMarks } from "../core/channel";
import { hatch, clock, badge, origin } from "./channelArt";
import { doubleBadge, doubleTargets, feedbackSince, markPush, showFeedback } from "./feedback";
import { drawToken, drawDimmedToken, tokenOpacity } from "./token";

const width = GRID.columns * tileSize;
const height = GRID.rows * tileSize;
type Context = CanvasRenderingContext2D;

export type ActionFocus = { beforeMove?: BattleState } & (
  | { kind: "area"; actionId: string; centre: Tile | null; ask?: string; follow?: string; id: null }
  | { kind: "skill" | "item"; actionId: string; id: string | null });

export type UnitFocus =
  | { kind: "wait"; id: string }
  | { kind: "shield"; id: string; facing: Facing }
  | { kind: "formation"; id: string | null; zone: Tile[] }
  | { kind: "inspect" | "shortcut"; id: string }
  | { kind: "attack" | "skills" | "items"; id: string | null }
  | ActionFocus
  | { kind: "approach"; id: string }
  | { kind: "mark"; id: string }
  | { kind: "flash"; event: CastEvent; id: null }
  | null;

function grass(ctx: Context) {
  ctx.fillStyle = "#0d0f14";
  ctx.fillRect(0, 0, width, height);
  for (let row = 0; row < GRID.rows; row++) {
    for (let col = 0; col < GRID.columns; col++) {
      ctx.fillStyle = (col + row) % 2 ? "#2b402c" : "#2f4530";
      ctx.fillRect(col * tileSize + 2, row * tileSize + 2, tileSize - 4, tileSize - 4);
    }
  }
}

function shot(ctx: Context, from: Tile, to: Tile, color: string, dashed = false) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = dashed ? 7 : 10;
  ctx.lineCap = "round";
  if (dashed) ctx.setLineDash([11, 16]);
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo((from.column + .5) * tileSize, (from.row + .5) * tileSize);
  ctx.lineTo((to.column + .5) * tileSize, (to.row + .5) * tileSize);
  ctx.stroke();
  ctx.restore();
}

function crosshair(pulse: Phaser.GameObjects.Graphics, hit: Tile) {
  const x = (hit.column + .5) * tileSize;
  const y = (hit.row + .5) * tileSize;
  pulse.lineStyle(7, 0xffffff).strokeCircle(x, y, 48);
  for (const sign of [-1, 1]) {
    pulse.lineBetween(x + sign * 34, y, x + sign * 60, y);
    pulse.lineBetween(x, y + sign * 34, x, y + sign * 60);
  }
}

class BattleScene extends Phaser.Scene {
  private board?: Phaser.Textures.CanvasTexture;
  private notches?: Phaser.GameObjects.Graphics;
  private pulse?: Phaser.GameObjects.Graphics;
  private reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private danger: Tile[] = [];
  private focus: UnitFocus = null;
  private state: BattleState | null = null;

  constructor() {
    super("Battle");
  }

  create() {
    this.board = this.textures.createCanvas("board", width, height)!;
    this.add.image(0, 0, this.board).setOrigin(0);
    this.pulse = this.add.graphics();
    this.notches = this.add.graphics();
    this.syncState(this.state, this.focus);
  }

  update(time: number) {
    if (!this.pulse || !this.state?.selectedUnitId) return;
    this.pulse.setAlpha(this.reducedMotion.matches ? 1 : .84 + .16 * Math.sin(time / 250));
  }

  syncState(state: BattleState | null, focus: UnitFocus, route: Tile[] | null = null, danger = this.danger) {
    this.danger = danger;
    // React may supply the initial state before Phaser has created the texture.
    if (this.board && state && this.state && state.log.length > this.state.log.length) {
      showFeedback(this, state, feedbackSince(this.state, state), this.reducedMotion.matches);
    }
    this.state = state;
    this.focus = focus;
    if (!this.board || !this.pulse || !this.notches) return;
    const ctx = this.board.getContext();
    this.pulse.clear();
    this.notches.clear();
    grass(ctx);
    if (!state) return;

    const selected = state.units.find(unit => unit.id === state.selectedUnitId);
    const skill = focus?.kind === "skill" || focus?.kind === "item";
    const flash = focus?.kind === "flash" ? focus.event : null;
    const spell = focus?.kind === "area" && selected?.skills.find(s => s.id === focus.actionId);
    const farther = selected && (skill || focus?.kind === "area")
      ? castingMoves(state, focus.actionId, focus.kind === "item") : [];
    if (flash) highlightArea(ctx, flash.tiles);
    if (spell && selected && focus?.kind === "area" && spell.area) {
      tintTiles(ctx, areaCentres(selected, spell), "rgba(255,206,118,.24)");
      if (focus.centre) highlightArea(ctx, areaTiles(focus.centre, spell.area, selected));
    }
    const directing = focus?.kind === "shield";
    const aiming = directing || !!spell || skill || focus?.kind === "attack" || focus?.kind === "shortcut" || focus?.kind === "approach";
    const forming = focus?.kind === "formation";
    if (forming) {
      tintTiles(ctx, focus.zone, "rgba(230,184,92,.22)");
      ctx.strokeStyle = "rgba(230,184,92,.85)";
      ctx.lineWidth = 7;
      for (const tile of focus.zone) atTile(ctx, tile, () => ctx.strokeRect(5, 5, 110, 110));
    }
    if (selected && !aiming && !forming) {
      tintTiles(ctx, reachableTiles(state, selected.id), "rgba(74,156,240,.35)");
    }
    if (danger.length) {
      tintTiles(ctx, danger, "rgba(255,70,55,.22)");
      ctx.strokeStyle = "rgba(255,110,95,.55)";
      ctx.lineWidth = 4;
      for (const tile of danger) atTile(ctx, tile, () => ctx.strokeRect(4, 4, 112, 112));
    }
    const inspection = focus?.kind === "inspect" || forming ? focus.id : null;
    if (inspection && state.units.some(unit => unit.id === inspection && unit.faction === "enemy")) {
      const area = inspectionArea(state, inspection);
      if (area) {
        tintTiles(ctx, area.move, "rgba(217,85,58,.22)");
        tintTiles(ctx, area.attack, "rgba(217,85,58,.50)");
      }
    }
    const action = focus?.kind === "skill" ? selected?.skills.find(s => s.id === focus.actionId) : undefined;
    const mend = action && "scale" in action.effect;
    if (selected && mend) {
      const allies = skillOptions(state, selected.id, action.id).map(o => o.hit).filter(u => !u.stealth?.hidden);
      tintTiles(ctx, allies, "rgba(90,200,120,.28)");
    }
    for (const { target } of farther) {
      if ("faction" in target && target.stealth?.hidden) continue;
      if (spell || mend) atTile(ctx, target, () => {
        ctx.globalAlpha = .45;
        ctx.fillStyle = mend ? "rgba(90,200,120,.28)" : "rgba(255,206,118,.24)";
        ctx.fillRect(2, 2, 116, 116);
        ctx.strokeStyle = mend ? "#6fd08a" : "#ffce76";
        ctx.lineWidth = 7;
        ctx.setLineDash([16, 10]);
        ctx.strokeRect(5, 5, 110, 110);
      });
    }
    const marks = channelMarks(state);
    for (const mark of marks) {
      for (const tile of mark.tiles) atTile(ctx, tile, () => hatch(ctx, mark.caster.faction === "enemy"));
    }
    const viewed = state.units.find(u => u.id === (inspection ?? focus?.id));
    if (directing && selected) shieldFront(ctx, selected, focus.facing);
    else if (viewed?.shield) shieldFront(ctx, viewed, viewed.facing);
    if (focus?.kind === "approach" && selected?.movedFrom) atTile(ctx, selected.movedFrom, () => origin(ctx));
    for (const unit of state.units.filter(onBoard)) {
      const finished = unit.faction === state.phase && unit.hasActed;
      const inspected = unit.id === inspection;
      const tile = flash?.casterId === unit.id ? flash.origin : unit;
      const previewing = directing && unit === selected;
      const opacity = tokenOpacity(state, unit, forming);
      atTile(ctx, tile, () => opacity < 1 ? drawDimmedToken(ctx, unit, inspected, opacity)
        : drawToken(ctx, unit, finished, inspected, previewing));
      const clockHere = marks.some(m => m.centre.column === tile.column && m.centre.row === tile.row);
      drawNotch(this.notches, previewing ? { ...unit, facing: focus.facing } : unit, tile, clockHere, opacity);
    }
    for (const mark of marks) {
      const occupied = state.units.some(u => onBoard(u) && u.column === mark.centre.column && u.row === mark.centre.row);
      atTile(ctx, mark.centre, () => clock(ctx, mark, occupied));
    }
    for (const unit of state.units) {
      if (unit.channel || unit.silencePhases) atTile(ctx, unit, () => {
        ctx.globalAlpha = tokenOpacity(state, unit, forming);
        badge(ctx, unit);
      });
    }
    if (selected) {
      const hasBadge = directing || selected.recovery || selected.stealth?.bonus;
      atTile(ctx, selected, () => {
        ctx.shadowColor = "#e6b85c";
        ctx.shadowBlur = 26;
        ctx.strokeStyle = "#b8862f";
        ctx.lineWidth = 8;
        if (hasBadge) ctx.stroke(new Path2D("M65 5H5V115H115V55"));
        else ctx.strokeRect(5, 5, 110, 110);
      });
      const x = selected.column * tileSize, y = selected.row * tileSize;
      this.pulse.lineStyle(8, 0xf4d48d);
      if (hasBadge) {
        this.pulse.beginPath().moveTo(x + 65, y + 5).lineTo(x + 5, y + 5).lineTo(x + 5, y + 115)
          .lineTo(x + 115, y + 115).lineTo(x + 115, y + 55).strokePath();
      } else this.pulse.strokeRoundedRect(x + 5, y + 5, 110, 110, 7);
      if (route && route.length > 1) {
        drawRoute(ctx, this.notches, state, selected, route);
        this.board.refresh();
        return;
      }
      if (directing) {
        shieldArrows(ctx, selected, focus.facing);
        this.board.refresh();
        return;
      }
      if (forming) {
        // Keep the selection distinct from the gold zone underneath it.
        this.pulse.lineStyle(6, 0xffeb94).strokeCircle(
          (selected.column + .5) * tileSize, (selected.row + .5) * tileSize, 51
        );
        this.board.refresh();
        return;
      }
      if (spell && focus?.kind === "area") {
        if (focus.centre) {
          for (const { hit, friendly } of areaHits(state, selected, spell, focus.centre)) {
            if (!hit.stealth?.hidden) atTile(ctx, hit, () => markTarget(ctx, friendly, false, true));
          }
          crosshair(this.pulse, focus.centre);
        }
        this.board.refresh();
        return;
      }
      if (!mend) for (const { target } of farther) {
        if ("faction" in target && !target.stealth?.hidden) atTile(ctx, target, () => {
          ctx.globalAlpha = .45;
          ctx.setLineDash([12, 8]);
          markTarget(ctx, target.faction === selected.faction, true);
        });
      }
      const targets = focus?.kind === "item" ? itemOptions : skillOptions;
      const options = skill ? targets(state, selected.id, focus.actionId) : attackOptions(state, selected.id);
      const chosen = aiming && options.find(option => option.aimed.id === focus.id);
      const self = action?.effect.type === "recovery" || action?.effect.type === "stealth";
      for (const { aimed } of options) {
        if (self || aimed.stealth?.hidden) continue;
        const friendly = aimed.faction === selected.faction;
        if (friendly && !skill && focus?.kind !== "attack") continue;
        if (mend) {
          atTile(ctx, aimed, () => {
            ctx.strokeStyle = "#6fd08a";
            ctx.lineWidth = 7;
            ctx.strokeRect(5, 5, 110, 110);
          });
          continue;
        }
        if (!skill && chosen && chosen.hit === aimed) continue;
        atTile(ctx, aimed, () => markTarget(ctx, friendly, skill));
      }
      if (chosen && !self && !chosen.hit.stealth?.hidden) {
        const { aimed, hit } = chosen;
        if (action?.push) markPush(ctx, state, selected, hit, action);
        else if (!skill || action?.effect.type === "damage") shot(ctx, selected, hit, hit.faction === selected.faction ? "#f5a524" : "#fff");
        if (hit !== aimed) shot(ctx, hit, aimed, "rgba(255,255,255,.75)", true);
        crosshair(this.pulse, hit);
      }
      if (!skill && focus?.kind !== "skills" && focus?.kind !== "items") {
        const hits = options.filter(o => o.aimed.faction !== selected.faction || focus?.kind === "attack");
        for (const unit of doubleTargets(state, selected, hits.map(o => o.hit))) {
          atTile(ctx, unit, () => doubleBadge(ctx, unit));
        }
      }
    }
    this.board.refresh();
  }
}

export function createBattle(parent: HTMLElement) {
  const scene = new BattleScene();
  const game = new Phaser.Game({
    parent,
    type: Phaser.CANVAS,
    width,
    height,
    backgroundColor: "#0d0f14",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene,
    input: false,
    audio: { noAudio: true },
  });
  return { game, scene };
}
