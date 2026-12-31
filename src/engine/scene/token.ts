import { drawElement } from "./creatureArt";
import { beastArt } from "./beastArt";
import { hasHide } from "../core/beasts";
import { iceMarks } from "./iceArt";
import { protectionMarks, recoveryGreen, stanceBadge } from "./stanceBadges";
import { roundedRect } from "./roundedRect";
import { isInBattle, selectionLocked, type BattleState, type BattleUnit } from "../core/battleState";

export function weaponIcon(rosterRef: string, range: number) {
  switch (rosterRef) {
    case "unit_hero_swordsman": return "sword";
    case "unit_knight": return "shield";
    case "unit_militia_archer":
    case "unit_bandit_archer": return "bow";
    case "unit_bandit_scout": return "dagger";
    case "unit_bandit_grunt": return "axe";
    case "unit_bandit_leader": return "crown";
    case "unit_mage":
    case "unit_bandit_sorcerer":
    case "unit_bandit_mage": return "staff";
    case "unit_brute": return "club";
    case "unit_villager": return "pitchfork";
    default: return range >= 2 ? "bow" : "sword";
  }
}

export function unitNumber(name: string) {
  const suffix = name.match(/ (\d+)$/);
  return suffix ? Number(suffix[1]) : null;
}

const classCodes = new Map([
  ["unit_fighter", "FI"], ["unit_guard", "GU"], ["unit_scout", "SC"],
  ["unit_fighter_speed", "FIs"], ["unit_guard_hp", "GUh"], ["unit_scout_attack", "SCa"],
  ["unit_mage_speed", "MAs"], ["unit_acolyte_magic", "ACm"], ["unit_monk_defense", "MOd"],
  ["unit_class_mage", "MA"], ["unit_acolyte", "AC"], ["unit_monk", "MO"],
]);

export function classLabel(rosterRef: string, name: string, promotedLetters?: string) {
  const code = classCodes.get(rosterRef);
  return code ? (promotedLetters ? promotedLetters + code.slice(2) : code) + (unitNumber(name) ?? "") : null;
}

// Original silhouettes on a 24-unit square, with negative space for small screens.
const weapons = {
  lance: "M1 21L14 8 13 5 24 0 19 11 16 10 4 24Z",
  fists: "M2 4H6V11H7V2H11V11H12V2H16V11H17V4H21V15L16 22H7L2 15Z",
  daggers: "M1 1L8 4 21 19 18 22 4 8Z M23 1L16 4 3 19 6 22 20 8Z",
  staff: "M12 0A6 6 0 1 1 11.99 0Z M12 3L9 6L12 9L15 6Z M7 12H17L14 15V24H10V15Z",
  sword: "M2 20L6 16 3 13 5 11 8 14 17 3 23 1 21 7 10 16 13 19 11 21 8 18 4 22Z",
  shield: "M3 4L12 1 21 4V11Q21 18 12 23Q3 18 3 11Z M12 5V19Q18 15 18 11V6Z",
  bow: "M4 1Q24 12 4 23L0 12Z M6 5L3 12 6 19Q16 12 6 5Z",
  dagger: "M12 0L17 8L15 14H21V17H14V21H15V24H9V21H10V17H3V14H9L7 8Z",
  axe: "M14 1H18V3H21V9H18V24H14V9Q9 9 4 15Q0 8 4 1Q9 4 14 3Z",
  crown: "M2 6L8 11 12 2 16 11 22 6 20 17H4Z M4 19H20V22H4Z",
  club: "M2 20L9 12 12 5 17 1 22 3 23 8 18 13 12 15 5 23Z M14 10L20 5 18 4Z",
  pitchfork: "M3 1L6 4V10H10V3L12 0 14 3V10H18V4L21 1V11L17 14H14V24H10V14H7L3 11Z",
};

type Context = CanvasRenderingContext2D;

export function tokenOpacity(state: BattleState, unit: BattleUnit, forming: boolean) {
  if (forming || state.phase !== "ally" || state.outcome || unit.faction !== "ally" ||
      unit.hasActed || !isInBattle(unit) || unit.id === state.selectedUnitId) return 1;
  return selectionLocked(state, unit) ? 0.45 : 1;
}

// Composite once so overlapping parts of the token fade together.
let buffer: Context | undefined;
export function drawDimmedToken(ctx: Context, unit: BattleUnit, inspected: boolean, opacity: number) {
  if (!buffer) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    buffer = canvas.getContext("2d")!;
    buffer.translate(20, 20);
  }
  buffer.clearRect(-20, -20, 160, 160);
  buffer.save();
  drawToken(buffer, unit, false, inspected);
  buffer.restore();
  ctx.globalAlpha = opacity;
  ctx.drawImage(buffer.canvas, -20, -20);
}

function drawWeapon(ctx: Context, unit: BattleUnit, ally: boolean, finished: boolean) {
  const number = unitNumber(unit.name);
  const icon = weaponIcon(unit.rosterRef, unit.stats.range);
  const size = number === null ? (unit.facing === "up" ? 58 : 67) : icon === "axe" ? 63 : 54;
  const x = number === null ? 60 : unit.facing === "left" ? 46 : 39;
  const y = unit.channel ? 57 : ally && unit.facing !== "up" ? 42 : 51;
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#101522";
  ctx.lineWidth = 1.6;
  ctx.fillStyle = "#fff";
  const path = new Path2D(weapons[icon]);
  ctx.stroke(path);
  ctx.fill(path, "evenodd");
  if (icon === "bow") {
    const arrow = new Path2D("M1 10.5H17V7L24 12 17 17V13.5H1Z");
    ctx.stroke(arrow);
    ctx.fill(arrow);
  }
  ctx.restore();

  if (number !== null) {
    ctx.font = "bold 64px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#101522";
    ctx.lineWidth = 8;
    ctx.fillStyle = "white";
    const baseline = finished ? 68 : y + 3;
    const centre = unit.facing === "right" ? 79 : 84;
    ctx.strokeText(String(number), centre, baseline);
    ctx.fillText(String(number), centre, baseline);
  }
}

function checkBadge(ctx: Context) {
  ctx.beginPath();
  ctx.arc(96, 24, 22, 0, Math.PI * 2);
  ctx.fillStyle = "#e9e3d1";
  ctx.fill();
  ctx.strokeStyle = "#0b0c11";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.stroke(new Path2D("M84 24l8 8 16-17"));
}

// The scene translates to the top left of a 120px tile before drawing.
export function drawToken(ctx: Context, unit: BattleUnit, finished: boolean, inspected: boolean, shieldPreview = false) {
  if (unit.downed) {
    ctx.save();
    ctx.translate(50, 55);
    ctx.rotate(-Math.PI / 2);
    ctx.scale(.8, .8);
    ctx.translate(-60, -49);
    ctx.globalAlpha = .6;
    tokenBody(ctx, unit, false, inspected);
    ctx.restore();
    if (unit.downCount === undefined) return;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = "#07080b";
      ctx.fillRect(9 + i * 35, 97, 33, 20);
      ctx.fillStyle = i < unit.downCount! ? "#ff6b57" : "#25242d";
      ctx.fillRect(12 + i * 35, 100, 27, 14);
    }
    ctx.beginPath();
    ctx.arc(89, 31, 29, 0, Math.PI * 2);
    ctx.fillStyle = "#b3261a";
    ctx.fill();
    ctx.strokeStyle = "#0b0c11";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = "800 52px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.fillText(String(unit.downCount), 89, 34);
    return;
  }
  tokenBody(ctx, unit, finished, inspected);
  iceMarks(ctx, unit);
  if (unit.sanctuary || unit.fortifyBonus || unit.aegis || unit.elementalShield || unit.imbue) {
    protectionMarks(ctx, unit);
  }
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
  if (unit.stealth?.hidden) {
    ctx.strokeStyle = "#c9c2ff";
    ctx.lineWidth = 5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    roundedRect(ctx, 7, 4, 106, 86, 20);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (unit.recovery || unit.stealth?.bonus || unit.confronting || unit.shield || shieldPreview) stanceBadge(ctx, unit);
  if (unit.confronting && unit.recovery) {
    ctx.save();
    ctx.translate(unit.column === 9 ? -65 : -80, 0);
    stanceBadge(ctx, { ...unit, recovery: undefined });
    ctx.restore();
  }
}

function horseshoe(ctx: Context, x: number, y: number, scale: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.arc(0, 0, 31, 0, Math.PI * 2);
  ctx.fillStyle = "#ffc355";
  ctx.fill();
  ctx.strokeStyle = "#3d210b";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineWidth = 10;
  ctx.stroke(new Path2D("M-24 -15H-12 M24 -15H12 M-18 -15V1a18 18 0 0 0 36 0V-15"));
  ctx.restore();
}

function tokenBody(ctx: Context, unit: BattleUnit, finished: boolean, inspected: boolean) {
  const ally = unit.faction === "ally";
  const shape = new Path2D(unit.wild || unit.companion || unit.creature || unit.form ? "M60 7A42 42 0 1 1 60 91A42 42 0 1 1 60 7Z" : ally
    ? "M12 8H108V55L60 90 12 55Z"
    : "M12 7L33 18H87L108 7V55L87 88H33L12 55Z");
  const gradient = ctx.createLinearGradient(0, 8, 0, 90);
  gradient.addColorStop(0, finished ? "#8c9098" : ally ? "#63b0ec" : "#d9553a");
  gradient.addColorStop(1, finished ? "#393b42" : ally ? "#1f5488" : "#6f1a10");
  ctx.lineJoin = "round";
  if (inspected) {
    ctx.strokeStyle = "#fff9da";
    ctx.lineWidth = 16;
    ctx.stroke(shape);
    ctx.strokeStyle = "#101522";
    ctx.lineWidth = 10;
    ctx.stroke(shape);
  }
  if (unit.stealth?.hidden) ctx.globalAlpha = .38;
  const beast = unit.creature && !unit.creature.element ? "spider" : unit.wild?.kind ?? (unit.companion?.kind !== "horse" && unit.companion?.kind);
  ctx.fillStyle = unit.wild || (unit.creature && !ally) ? gradient : beast ? (finished ? "#416766" : "#09857e") : unit.companion ? "#ffbb4f" : gradient;
  ctx.fill(shape);
  ctx.strokeStyle = ally ? (finished ? "#bcbec2" : "#d7ebff") : "#2a0a06";
  ctx.lineWidth = 5;
  ctx.stroke(shape);
  // Inset from the gold selection rim and behind the label, notches and badges.
  if (unit.recovery) {
    ctx.beginPath();
    roundedRect(ctx, 13, 12, 94, 77, 18);
    ctx.strokeStyle = recoveryGreen;
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  if (unit.stealth?.hidden) ctx.globalAlpha = .9;
  else if (finished) ctx.globalAlpha = 0.7;
  const letters = classLabel(unit.rosterRef, unit.name, unit.promotedLetters);
  const variant = classCodes.get(unit.rosterRef)?.length === 3;
  if (beast === "boar" || beast === "spider") {
    const art = beastArt[beast];
    ctx.save();
    ctx.translate(19, 8);
    ctx.scale(.82, .82);
    ctx.fillStyle = unit.wild ? "#fff2df" : "#ccfff5";
    ctx.fill(new Path2D(art.shape));
    ctx.fillStyle = unit.wild ? "#50150c" : "#073b40";
    ctx.fill(new Path2D(art.detail), "evenodd");
    ctx.restore();
  } else if (beast === "hawk") {
    ctx.fillStyle = "#ccfff5";
    ctx.fill(new Path2D("M19 27L50 40L60 29L70 40L101 27L89 49H78L86 54L68 61L74 80H46L52 61L34 54L42 49H31Z"));
    ctx.fillStyle = "#073b40";
    ctx.fill(new Path2D("M53 43H67L60 53Z"));
  } else if (beast) {
    const face = new Path2D(beast === "wolf"
      ? "M26 22L49 35Q60 32 71 35L94 22L88 58L60 84L32 58Z"
      : "M36 45A13 13 0 1 1 51 35Q60 33 69 35A13 13 0 1 1 84 45A29 26 0 1 1 36 45Z");
    ctx.fillStyle = "#ccfff5";
    ctx.fill(face);
    ctx.fillStyle = "#052c36";
    ctx.fill(new Path2D("M40 47L53 51L50 56L42 54Z M80 47L67 51L70 56L78 54Z M51 63H69Q60 80 51 63Z"));
  } else if (unit.companion) horseshoe(ctx, 60, 49, 1);
  else if (unit.form) {
    drawElement(ctx, unit.form.element);
    ctx.font = "900 33px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#09172d";
    ctx.fillStyle = "#fff";
    ctx.strokeText("SU", 32, 75);
    ctx.fillText("SU", 32, 75);
  } else if (unit.creature?.element) drawElement(ctx, unit.creature.element);
  else if (letters) {
    // Keep longer labels above the shield point, with room for the check.
    const baseline = hasHide(unit) || unit.channel || unit.dazzled ? 56 : variant ? (finished || unit.facing === "up" ? 47 : 37) : (finished ? 59 : ally ? 46 : 54);
    const width = variant && finished ? 72 : unit.facing === "left" || unit.facing === "right" ? 78 : 88;
    ctx.font = unit.channel ? "bold 46px Arial, sans-serif" : variant ? "bold 50px Arial, sans-serif" : "bold 56px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#101522";
    ctx.lineWidth = 7;
    ctx.fillStyle = "#fff";
    ctx.strokeText(letters, 60, baseline, width);
    ctx.fillText(letters, 60, baseline, width);
    if (unit.weapon && Object.hasOwn(weapons, unit.weapon.id)) {
      // A small equipment crest sits below the letters, above the HP strip.
      const path = new Path2D(weapons[unit.weapon.id as keyof typeof weapons]);
      ctx.save();
      ctx.translate(45, unit.channel ? 68 : 62);
      ctx.scale(1.25, 1.25);
      ctx.lineWidth = 3;
      ctx.stroke(path);
      ctx.fillStyle = "#ffdf95";
      ctx.fill(path);
      ctx.restore();
    }
  } else {
    drawWeapon(ctx, unit, ally, finished);
  }
  if (unit.mounted) horseshoe(ctx, unit.bleed ? 55 : 94, 72, .74);
  if (unit.downed) return;
  ctx.beginPath();
  if (unit.stealth?.hidden) ctx.globalAlpha = .55;
  const bar = unit.facing === "down" ? 99 : 96;
  roundedRect(ctx, 10, bar, 100, 16, 5);
  ctx.fillStyle = "#07080b";
  ctx.fill();
  const hp = unit.hp / unit.maxHp;
  ctx.fillStyle = hp <= 0.25 ? "#f0b24a" : "#7bd389";
  ctx.fillRect(13, bar + 3, hp * 94, 10);
  ctx.globalAlpha = 1;
  if (finished) {
    ctx.save();
    if (unit.blinded || hasHide(unit)) {
      ctx.translate(-10, 66);
      ctx.scale(.7, .7);
    } else if (!unit.channel) {
      if (unit.recovery && unit.confronting) ctx.translate(0, 47);
      else if (unit.recovery || unit.stealth?.bonus || unit.confronting || unit.shield) ctx.translate(-73, 0);
    }
    if (!hasHide(unit) && !unit.blinded && (variant || unit.channel)) {
      ctx.translate(32, 0);
      ctx.scale(.72, .72);
    }
    checkBadge(ctx);
    ctx.restore();
  }
}
