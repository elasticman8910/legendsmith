import { subjects, type BoardCamera } from "./camera";
import { dropSquares } from "../core/riding";
import { drawLeash } from "./creatureArt";
import { summonOptions } from "../core/summon";
import { cornerSnowflake, frostedFloor } from "./iceArt";
import { atIllusion } from "../core/ice";
import { crosshair, drawAreaAim, drawAreaTargets } from "./areaArt";
import { castingMoves } from "../core/actionReach";
import type { Facing } from "../core/facing";
import { shot, markTarget, showHolds, shieldFront, shieldArrows, tintTiles, highlightArea, atTile, drawNotch, drawRoute } from "./tileArt";
import { broodTiles } from "../core/summon";
import { dispelTargets, itemOptions, skillOptions } from "../core/skills";
import { inspectionArea } from "../core/boardReach";
import Phaser from "phaser";
import { rubbleTargets } from "../core/rubbleAttack";
import { rubbleArt } from "./rubbleArt";
import { lineTiles } from "../core/thrust";
import { attackOptions } from "../core/combat";
import { reachableTiles } from "../core/movement";
import { GRID } from "../core/placeUnits";
import { onBoard, type BattleState, type Tile } from "../core/battleState";
import { channelMarks } from "../core/channel";
import { hatch, clock, origin } from "./channelArt";
import { doubleBadge, doubleTargets, markPush, rearBadge, rearTargets } from "./feedback";
import { annotation, figures, paintBoard } from "./diamondArt";
import { ground, type Diamond, width, height, squareToScreen, tileCentre, tileSize } from "./projection";
import { SpriteStage } from "./spriteStage";
import { SpriteView } from "./spriteView";
import { MotionBoard } from "./motion";
import { motionScale, type Motion } from "./playback";

type Context = CanvasRenderingContext2D;

export type ActionFocus = { beforeMove?: BattleState } & (
  | { kind: "area"; actionId: string; centre: Tile | null; landing?: Tile; ask?: string; follow?: string; id: null }
  | { kind: "skill" | "item"; actionId: string; id: string | null; square?: Tile; element?: import("../core/creatures").Element });

export type UnitFocus =
  | { kind: "speaker"; id: string }
  | { kind: "drop"; id: null }
  | { kind: "illusion"; id: string }
  | { kind: "wait"; id: string }
  | { kind: "shield"; id: string; facing: Facing; rune?: import("../core/runes").Rune; hold?: import("../core/shield").GuardChoice }
  | { kind: "formation"; id: string | null; zone: Tile[] }
  | { kind: "inspect" | "shortcut"; id: string }
  | { kind: "rubble"; id: null; stacks: number }
  | { kind: "attack"; id: string | null; square?: Tile }
  | { kind: "skills" | "items"; id: string | null }
  | ActionFocus
  | { kind: "approach"; id: string }
  | { kind: "mark"; id: string }
  | null;

function grass(ctx: Context) {
  ctx.fillStyle = "#0d0f14";
  ctx.fillRect(0, 0, width, height);
  for (let row = 0; row < GRID.rows; row++) {
    for (let col = 0; col < GRID.columns; col++) {
      ctx.fillStyle = (col + row) % 2 ? "#2b402c" : "#2f4530";
      const { x, y } = squareToScreen({ column: col, row });
      ctx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
    }
  }
}

class BattleScene extends Phaser.Scene {
  readonly sprites = new SpriteStage();
  controller?: BoardCamera;
  cursor?: Tile;
  private route: Tile[] | null = null;
  get diamond(): Diamond | undefined { return this.controller?.view; }

  refreshView(cursor = this.cursor) {
    if (cursor && (cursor.row !== this.cursor?.row || cursor.column !== this.cursor?.column)) {
      this.controller?.follow([cursor]);
    }
    this.cursor = cursor;
    this.renderBoard();
  }
  private overlay?: Phaser.GameObjects.Container;
  private board?: Phaser.Textures.CanvasTexture;
  private notches?: Phaser.GameObjects.Graphics;
  private pulse?: Phaser.GameObjects.Graphics;
  private reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private danger: Tile[] = [];
  private focus: UnitFocus = null;
  private state: BattleState | null = null;

  motion?: MotionBoard;
  constructor(public mode: Motion, private ready?: (motion: MotionBoard) => void) {
    super("Battle");
  }

  create() {
    this.board = this.textures.createCanvas("board", width, height)!;
    this.add.image(0, 0, this.board).setOrigin(0);
    this.pulse = this.add.graphics();
    this.notches = this.add.graphics();
    this.overlay = this.add.container(0, 0, [this.pulse, this.notches]);
    this.syncState(this.state, this.focus);
  }

  update(time: number) {
    time = this.motion?.clock?.at(time) ?? time;
    const breathe = this.sprites.due(time, this.motion?.scale ?? 0);
    const moving = this.controller?.tick();
    if (this.motion?.playing) {
      this.motion.view.tick(time);
      return this.renderBoard();
    }
    if (moving || breathe) this.renderBoard();
    if (!this.pulse || !this.state?.selectedUnitId) return;
    this.pulse.setAlpha(!this.motion?.scale ? 1 : .84 + .16 * Math.sin(time / 250));
  }

  syncState(state: BattleState | null, focus: UnitFocus, route: Tile[] | null = null, danger = this.danger, dragged: Tile[] | null = null) {
    if (this.board && state) {
      const scale = motionScale(this.mode, this.reducedMotion.matches);
      if (this.controller) {
        this.controller.scale = scale;
        if (this.state) {
          const targets = subjects(this.state, state, focus?.id !== this.focus?.id ? focus?.id : null);
          if (focus?.kind === "area" && focus.centre && focus !== this.focus) targets.push(focus.centre);
          this.controller.follow(targets);
        }
      }
      if (!this.motion) {
        this.motion = new MotionBoard(this, state, scale, () => this.renderBoard(), SpriteView);
        this.ready?.(this.motion);
      }
      this.motion.scale = scale;
      if (this.state && this.state !== state && focus?.kind !== "formation") {
        this.motion.transition(this.state, state, dragged);
      }
    }
    this.danger = danger;
    this.state = state;
    this.focus = focus;
    this.route = route;
    this.renderBoard();
  }

  private renderBoard(route = this.route) {
    if (!this.board || !this.pulse || !this.notches || !this.motion) return;
    const matrix = this.diamond && ground(this.diamond);
    this.overlay?.setPosition(matrix?.e ?? 0, matrix?.f ?? 0).setScale(1, matrix ? .5 : 1);
    for (const graphic of [this.pulse, this.notches]) {
      graphic.setRotation(matrix?.angle ?? 0).setScale(matrix?.scale ?? 1);
    }
    paintBoard(this.board.getContext(), this.diamond, () => this.drawBoard(route));
    if (this.focus?.kind === "speaker") {
      const unit = this.state?.units.find(u => u.id === this.focus?.id);
      if (unit) {
        const ctx = this.board.getContext();
        ctx.save();
        if (matrix) ctx.setTransform(matrix);
        atTile(ctx, unit, () => {
          ctx.beginPath();
          ctx.rect(-5000, -5000, 10000, 10000);
          ctx.rect(4, 4, 112, 112);
          ctx.fillStyle = "#0007";
          ctx.fill("evenodd");
          ctx.lineWidth = 10;
          ctx.strokeStyle = ctx.fillStyle = "#ffda79";
          ctx.strokeRect(5, 5, 110, 110);
          if (!matrix) ctx.fill(new Path2D(unit.row === GRID.rows - 1
            ? "M32 -55H88L60 -12Z" : "M32 170H88L60 128Z"));
        });
        ctx.restore();
        if (this.diamond && this.sprites.person(unit)) (this.motion.view as SpriteView).speaker(ctx, unit, this.diamond);
      }
    }
    this.board.refresh();
  }

  private drawBoard(route: Tile[] | null) {
    if (!this.board || !this.pulse || !this.notches || !this.motion) return;
    const state = this.motion.playing ? this.motion.view.state : this.state;
    const focus = this.motion.playing ? null : this.focus;
    const danger = this.danger;
    const ctx = this.board.getContext();
    this.pulse.clear();
    this.notches.clear();
    grass(ctx);
    if (!state) return;

    if (this.cursor && this.diamond) {
      const { x,y } = squareToScreen(this.cursor);
      this.pulse.lineStyle(9, 0xffffff);
      for (const i of [1, -1]) for (const j of [1, -1]) {
        const a = x + (i === 1 ? 6 : 114), b = y + (j === 1 ? 6 : 114);
        this.pulse.beginPath().moveTo(a + i*34, b).lineTo(a,b).lineTo(a,b + j*34).strokePath();
      }
    }
    const selected = state.units.find(unit => unit.id === state.selectedUnitId);
    const skill = focus?.kind === "skill" || focus?.kind === "item";
    const spell = focus?.kind === "area" && selected?.skills.find(s => s.id === focus.actionId);
    const farther = selected && (skill || focus?.kind === "area")
      ? castingMoves(state, focus.actionId, focus.kind === "item") : [];
    if (spell && selected && focus?.kind === "area" && spell.area) {
      drawAreaAim(ctx, state, selected, spell, focus);
    }
    if (selected?.weapon?.pattern === "line" &&
      (focus?.kind === "attack" || focus?.kind === "shortcut" || focus?.kind === "approach")) {
      const target = state.units.find(u => u.id === focus.id) ?? (focus.kind === "attack" && focus.square);
      if (target) highlightArea(ctx, lineTiles(selected, target, state));
      else tintTiles(ctx, lineTiles(selected, undefined, state), "rgba(255,206,118,.24)");
    }
    const directing = focus?.kind === "shield";
    const aiming = focus?.kind === "drop" || directing || !!spell || skill || focus?.kind === "attack" || focus?.kind === "shortcut" || focus?.kind === "approach";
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
    const inspected = state.units.find(u => u.id === inspection);
    if (!forming && (inspected || selected)) drawLeash(ctx, state, inspected ?? selected!);
    const action = focus?.kind === "skill" ? selected?.skills.find(s => s.id === focus.actionId) : undefined;
    if (selected && action?.effect.type === "brood") {
      tintTiles(ctx, broodTiles(state, selected, action.effect.count), "rgba(90,200,120,.55)");
    }
    const mend = action && "scale" in action.effect;
    if (selected && mend) {
      const allies = skillOptions(state, selected.id, action.id).map(o => o.hit).filter(u => !u.stealth?.hidden);
      tintTiles(ctx, allies, "rgba(90,200,120,.28)");
    }
    for (const { target } of farther) {
      if ("faction" in target && target.stealth?.hidden) continue;
      if (spell || mend || "stacks" in target) atTile(ctx, target, () => {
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
      for (const tile of mark.tiles) atTile(ctx, tile, () => hatch(ctx, mark));
    }
    const viewed = state.units.find(u => u.id === (inspection ?? focus?.id));
    if (directing && selected && focus.hold !== "confront") shieldFront(ctx, selected, focus.facing);
    else if (viewed?.shield) shieldFront(ctx, viewed, viewed.facing);
    showHolds(ctx, state, directing && focus.hold && selected ? {
      ...selected, facing: focus.facing,
      confronting: focus.hold === "confront" ? { priorFacing: selected.facing } : undefined,
    } : undefined);
    if (focus?.kind === "approach" && selected?.movedFrom) atTile(ctx, selected.movedFrom, () => origin(ctx));
    const occupiedIce: Tile[] = [];
    for (const owner of state.units) {
      if (!owner.illusion) continue;
      const occupied = state.units.some(u => onBoard(u) && atIllusion(owner, u));
      frostedFloor(ctx, owner.illusion, occupied);
      if (occupied) occupiedIce.push(owner.illusion);
    }
    for (const rock of state.rubble ?? []) atTile(ctx, rock, () => rubbleArt(ctx, rock));
    if (selected && (focus?.kind === "attack" || focus?.kind === "skill")) {
      for (const rock of rubbleTargets(state, selected, action)) {
        atTile(ctx, rock, () => markTarget(ctx, false, skill));
        if (focus.square?.column === rock.column && focus.square.row === rock.row) {
          atTile(ctx, rock, () => {
            ctx.strokeStyle = "#fff";
            ctx.lineWidth = 6;
            ctx.strokeRect(4, 4, 112, 112);
          });
        }
      }
    }
    figures(ctx, () => this.motion!.view.draw(ctx, this.notches!, state, inspection, forming, marks.map(m => m.centre),
      directing ? focus.facing : undefined));
    for (const square of occupiedIce) cornerSnowflake(ctx, square);
    for (const mark of marks) {
      const occupied = state.units.some(u => onBoard(u) && u.column === mark.centre.column && u.row === mark.centre.row);
      atTile(ctx, mark.centre, () => annotation(ctx, mark.centre, () => clock(ctx, mark, occupied)));
    }
    if (selected) {
      const hasBadge = !this.diamond && (directing || selected.recovery || selected.stealth?.bonus);
      atTile(ctx, selected, () => {
        ctx.shadowColor = "#e6b85c";
        ctx.shadowBlur = 26;
        ctx.strokeStyle = "#b8862f";
        ctx.lineWidth = 8;
        if (hasBadge) ctx.stroke(new Path2D("M65 5H5V115H115V55"));
        else ctx.strokeRect(5, 5, 110, 110);
      });
      const { x, y } = squareToScreen(selected);
      this.pulse.lineStyle(8, 0xf4d48d);
      if (this.diamond) {
        // Keep the gold rim below the standing token.
        atTile(ctx, selected, () => {
          ctx.lineWidth = 7;
          ctx.strokeStyle = "#ffda79";
          ctx.strokeRect(5, 5, 110, 110);
        });
      } else if (hasBadge) {
        this.pulse.beginPath().moveTo(x + 65, y + 5).lineTo(x + 5, y + 5).lineTo(x + 5, y + 115)
          .lineTo(x + 115, y + 115).lineTo(x + 115, y + 55).strokePath();
      } else this.pulse.strokeRoundedRect(x + 5, y + 5, 110, 110, 7);
      if (route && route.length > 1) {
        drawRoute(ctx, this.notches, state, selected, route);
        return;
      }
      if (directing) {
        shieldArrows(ctx, selected, focus.facing);
        return;
      }
      if (forming) {
        // Keep the selection distinct from the gold zone underneath it.
        this.pulse.lineStyle(6, 0xffeb94).strokeCircle(
          tileCentre(selected).x, tileCentre(selected).y, 51
        );
        return;
      }
      if (focus?.kind === "drop") {
        const tiles = dropSquares(state, selected);
        tintTiles(ctx, tiles, "rgba(255,187,61,.34)");
        for (const t of tiles) atTile(ctx, t, () => {
          ctx.strokeStyle = "#ffcf60"; ctx.lineWidth = 8;
          ctx.strokeRect(5,5,110,110);
        });
        return;
      }
      if (spell && focus?.kind === "area") {
        drawAreaTargets(ctx, this.pulse, state, selected, spell, focus);
        return;
      }
      if (focus?.kind === "skill" && action?.effect.type === "summon") {
        const { tiles } = summonOptions(state, selected, action)!;
        tintTiles(ctx, tiles, "rgba(255,206,118,.35)");
        for (const tile of tiles) atTile(ctx, tile, () => markTarget(ctx, true, true));
        if (focus.square) crosshair(this.pulse, focus.square);
        return;
      }
      if (focus?.kind === "skill" && action?.effect.type === "dispel") {
        for (const { square, target } of dispelTargets(state, selected, action)) {
          atTile(ctx, square, () => markTarget(ctx, !target || target.faction === selected.faction, true));
        }
        if (focus.square) crosshair(this.pulse, focus.square);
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
      const self = action?.effect.type === "sacrifice" || action?.effect.type === "ice_illusion" || action?.effect.type === "fortify" || action?.effect.type === "recovery" || action?.effect.type === "stealth";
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
        else if ((!skill && selected.weapon?.pattern !== "line") || action?.effect.type === "damage") shot(ctx, selected, hit, hit.faction === selected.faction ? "#f5a524" : "#fff");
        if (hit !== aimed) shot(ctx, hit, aimed, "rgba(255,255,255,.75)", true);
        crosshair(this.pulse, hit);
      }
      if (!skill && focus?.kind !== "skills" && focus?.kind !== "items") {
        const hits = options.filter(o => o.aimed.faction !== selected.faction || focus?.kind === "attack");
        for (const unit of rearTargets(selected, hits)) atTile(ctx, unit, () => annotation(ctx, unit, () => rearBadge(ctx, unit)));
        for (const unit of doubleTargets(state, selected, hits.map(o => o.hit))) {
          atTile(ctx, unit, () => annotation(ctx, unit, () => doubleBadge(ctx, unit)));
        }
      }
    }
  }
}

export function createBattle(parent: HTMLElement, mode: Motion, ready?: (motion: MotionBoard) => void) {
  const scene = new BattleScene(mode, ready);
  const game = new Phaser.Game({
    canvas: document.createElement("canvas"),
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
