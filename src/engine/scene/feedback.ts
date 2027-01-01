import { stageOf } from "./spriteStage";
import type Phaser from "phaser";
import { diamondOf, project, anchor, height, width, squareToScreen } from "./projection";
import { GRID } from "../core/placeUnits";
import { attackSource, rearBonus, hitResult, pushPlan, skillImpact } from "../core/combat";
import { onBoard, type BattleState, type BattleUnit } from "../core/battleState";
import type { Skill } from "../../translate/skillRegistry";
import { roundedRect } from "./roundedRect";

type Context = CanvasRenderingContext2D;

export function doubleTargets(state: BattleState, user: BattleUnit, hits: BattleUnit[]) {
  if (!state.rules.second_hit) return [];
  const source = attackSource(state, user);
  return [...new Set(hits)].filter(hit => !hit.stealth?.hidden && hitResult(source, hit, true).secondDamage);
}

export function rearTargets(user: BattleUnit, options: { aimed: BattleUnit; hit: BattleUnit }[]) {
  return [...new Set(options.filter(({ aimed, hit }) =>
    !hit.stealth?.hidden && rearBonus(user, hit, aimed) > 0).map(o => o.hit))];
}

export function rearBadge(ctx: Context, unit: BattleUnit) {
  ctx.translate(unit.column === 0 ? 99 : 78, unit.row === 0 ? 100 : -5);
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, Math.PI * 2);
  ctx.fillStyle = "#e6b85c";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#0b0c11";
  ctx.stroke();
  ctx.stroke(new Path2D("M-10 7L0 -5L10 7M-11 -11H11"));
}

export function doubleBadge(ctx: Context, unit: BattleUnit) {
  // Use the lower edge on row zero so the badge never clips or hides the letters.
  const x = unit.column === 0 ? 40 : 16;
  const y = unit.row === 0 ? 104 : -5;
  ctx.beginPath();
  roundedRect(ctx, x - 36, y - 24, 72, 48, 24);
  ctx.fillStyle = "#e6b85c";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#0b0c11";
  ctx.stroke();
  ctx.fillStyle = "#1d1508";
  ctx.font = "800 48px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("×2", x, y + 2, 63);
}

export function markPush(ctx: Context, state: BattleState, user: BattleUnit, hit: BattleUnit, skill: Skill) {
  if (skill.effect.type !== "damage" || skillImpact(user, hit, skill.effect, hit, skill.contact).defeats) return;
  const { tile, offBoard, blocked } = pushPlan(state, user, hit);
  const landing = offBoard ? hit : tile;
  ctx.save();
  const { x, y } = squareToScreen(landing);
  ctx.translate(x, y);
  ctx.lineWidth = 7;
  if (blocked) {
    ctx.strokeStyle = "#a0a6b8";
    ctx.setLineDash([15, 10]);
    ctx.strokeRect(5, 5, 110, 110);
  } else {
    ctx.fillStyle = "rgba(230,184,92,.20)";
    ctx.fillRect(2, 2, 116, 116);
    ctx.strokeStyle = "#e6b85c";
    ctx.strokeRect(5, 5, 110, 110);
    ctx.translate(60, 60);
    ctx.rotate(Math.atan2(tile.row - hit.row, tile.column - hit.column));
    ctx.strokeStyle = "#f4d48d";
    ctx.lineWidth = 10;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.stroke(new Path2D("M-31 0H31 M6 -25L31 0 6 25"));
  }
  ctx.restore();
}

type Pop = { unit: BattleUnit; amount: number; delay: number };

export function feedbackSince(previous: BattleState, state: BattleState,
  events = state.log.slice(previous.log.length)) {
  const pops: Pop[] = [];
  for (const event of events) {
    if (event.type === "cast" || event.type === "attack") {
      for (const hit of event.type === "cast" ? event.hits : [event]) {
        const unit = state.units.find(u => u.id === hit.targetId)!;
        if (hit.healed) pops.push({ unit, amount: hit.healed, delay: 0 });
        if (hit.strikes) hit.strikes.forEach((n, i) => pops.push({ unit, amount: -n, delay: i * 140 }));
        else if (!hit.immune && !hit.cleansed && !hit.statusOnly) pops.push({ unit, amount: -hit.damage, delay: 0 });
        for (const share of [hit.shared, hit.sharedBack]) {
          if (!share) continue;
          const owner = state.units.find(u => u.id === share.id)!;
          if (share.damage) pops.push({ unit: owner, amount: -share.damage, delay: 0 });
          if ("second" in share && share.second) pops.push({ unit: owner, amount: -share.second, delay: 250 });
        }
        if (hit.burn) {
          const id = event.type === "attack" ? event.attackerId : event.casterId;
          pops.push({ unit: state.units.find(u => u.id === id)!, amount: -hit.burn, delay: 0 });
        }
        if (hit.iceDamage) pops.push({ unit, amount: -hit.iceDamage, delay: 120 });
        if (hit.secondIceDamage) pops.push({ unit, amount: -hit.secondIceDamage, delay: 370 });
        if (hit.addedDamage) pops.push({ unit, amount: -hit.addedDamage, delay: 120 });
        if (hit.secondAddedDamage) pops.push({ unit, amount: -hit.secondAddedDamage, delay: 370 });
        if ("secondDamage" in hit && hit.secondDamage) {
          pops.push({ unit, amount: -hit.secondDamage, delay: 250 });
        }
      }
    } else if (event.type === "aid" && event.targetId === event.unitId) {
      for (const unit of state.units) {
        const old = previous.units.find(u => u.id === unit.id)!;
        if (unit.hp !== old.hp) pops.push({ unit, amount: unit.hp - old.hp, delay: 0 });
      }
    } else if ((event.type === "devotion" || event.type === "dispel") && event.targetId && event.healed) {
      const unit = state.units.find(u => u.id === event.targetId)!;
      pops.push({ unit, amount: event.healed, delay: 0 });
    } else if (event.type === "bleed") {
      const unit = state.units.find(u => u.id === event.unitId)!;
      pops.push({ unit, amount: -event.lost, delay: 0 });
    } else if (event.type === "recovered" || event.type === "tether" || event.type === "wellspring") {
      const unit = state.units.find(u => u.id === event.unitId)!;
      pops.push({ unit, amount: event.healed, delay: 0 });
    } else if (event.type === "heal" || event.type === "item" || event.type === "revive") {
      const unit = state.units.find(u => u.id === event.targetId)!;
      const before = previous.units.find(u => u.id === unit.id)!;
      if (event.hpAfter > before.hp) pops.push({ unit, amount: event.hpAfter - before.hp, delay: 0 });
    }
  }
  return pops;
}

// Reserve separate spaces for hits in the same column. Use the gaps between
// tokens in a crowd and allow a longer rise where the tile above is clear.
export function positionFeedback(state: BattleState, pops: Pop[]) {
  const used = new Set<number>();
  return pops.map(pop => {
    const { row, column } = pop.unit;
    const above = row > 0 && !state.units.some(u => onBoard(u) &&
      u.row === row - 1 && u.column === column);
    const firstOfTwo = !pop.delay && pops.some(p => p.unit === pop.unit && p.delay);
    const spaces = Array.from({ length: GRID.rows - 1 }, (_, i) => anchor({ row: i + 1, column }, "head").y);
    const head = anchor(pop.unit, "head");
    const ideal = head.y - (above && firstOfTwo ? 64 : 0);
    if (above && firstOfTwo) spaces.push(ideal);
    spaces.sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal) || b - a);
    const key = (y: number) => column * height + y;
    const y = spaces.find(pos => !used.has(key(pos))) ?? spaces[0];
    used.add(key(y));
    const rise = above && !pop.delay && y === ideal ? Math.min(42, y - 40) : 6;
    return { ...pop, x: head.x, y, rise };
  });
}

export function showFeedback(scene: Phaser.Scene, state: BattleState, pops: Pop[], reduced: boolean, scale = 1, index?: number) {
  const texts: Phaser.GameObjects.Text[] = [];
  for (const { x, y, rise, amount, delay, unit } of positionFeedback(state, pops).filter((_, i) => index === undefined || index === i)) {
    const display = () => {
      const heal = amount > 0;
      const text = scene.add.text(x, y, (heal ? "+" : "−") + Math.abs(amount), {
        fontFamily: "Arial, sans-serif", fontStyle: "bold", fontSize: "56px",
        color: heal ? "#a8f0b8" : "#fff", stroke: "#090b10", strokeThickness: 7,
        shadow: { color: heal ? "#46c86e" : "#ff5a46", blur: 9, fill: true },
      }).setOrigin(.5);
      texts.push(text);
      if (text.width > 114) text.displayWidth = 114;
      if (diamondOf(scene)) {
        const position = () => {
          const view = diamondOf(scene);
          if (!view) return;
          const head = project(unit, view);
          const size = view.span / 190;
          text.setScale(size).setPosition(head.x, Math.max(35 * size,
            head.y - view.span * (!unit.downed && stageOf(scene)?.person(unit) ? 1.02 : .72) - size * (rise * (1 - text.alpha) + (delay ? 58 : 0))));
        };
        position();
        scene.events.on("postupdate", position);
        text.once("destroy", () => scene.events.off("postupdate", position));
      }
      if (reduced) scene.time.delayedCall(1000, () => text.destroy());
      else scene.tweens.add({ targets: text, y: text.y - rise, alpha: 0, duration: 950 * scale,
        onComplete: () => text.destroy() });
    };
    if (delay && reduced) scene.time.delayedCall(delay, display);
    else display();
  }
  return texts;
}

// Stay at the departure square as the figure retreats. Leave room for
// damage numbers above it, even when motion is off.
export function showFlight(scene: Phaser.Scene, unit: BattleUnit) {
  const text = scene.add.text(0, 0, "Fled", {
    fontFamily: "Arial, sans-serif", fontStyle: "bold", fontSize: "48px",
    color: "#ffe29a", stroke: "#090b10", strokeThickness: 8,
  }).setOrigin(.5);
  const position = () => {
    const view = diamondOf(scene);
    const { x, y } = project(unit, view);
    const half = text.width / 2;
    text.setPosition(Math.max(half, Math.min(width - half, x)),
      Math.max(32, Math.min(height - 32, y - (view ? view.span * (!unit.downed && stageOf(scene)?.person(unit) ? .45 : .18) : 0))));
  };
  position();
  scene.events.on("postupdate", position);
  text.once("destroy", () => scene.events.off("postupdate", position));
  scene.time.delayedCall(1000, () => text.destroy());
  return text;
}
