import { onBoard, type BattleUnit, type Tile } from "../core/battleState";
import { face, identity } from "../../translate/unitNames";

export const views = ["back_r", "front_r", "front_l", "back_l"] as const;
export type View = typeof views[number];
export type Pieces = Record<string, number[]>;
type Body = "m" | "f";
type Look = { id: string; body: Body; pictures: Pieces; legs?: string; rows?: Pieces };
type Kind = "unit_fighter" | "unit_scout" | "unit_guard" | "unit_class_mage" | "unit_acolyte" | "unit_monk";
type ClassArt = { weapon: string; looks: Look[]; bodies: Record<Body, { legs: Pieces }> };
export type Pack = { version: number; body: number; classes: Record<Kind, ClassArt> };
export type Clip = {
  ms: number; frames: number; v: Record<View, number[]>; at?: number[]; top?: string; rows?: Record<View, number[]>;
};
type Moves = { idle: Clip; run: Record<string, Clip>; hide?: Record<string, Clip>; recover?: Clip };
export type Person = {
  kind: Kind; look: Look; legs: Pieces; height: number;
  sheet: ImageBitmap; legSheet: ImageBitmap; moves: Moves;
};

function kindOf(unit: BattleUnit): Kind | undefined {
  if (unit.promotedLetters || unit.mounted || unit.companion || unit.wild ||
      unit.creature || unit.form || unit.defeated) return;
  switch (unit.rosterRef) {
    case "unit_fighter": case "unit_fighter_speed": return "unit_fighter";
    case "unit_scout": case "unit_scout_attack": return "unit_scout";
    case "unit_guard": case "unit_guard_hp": return "unit_guard";
    case "unit_class_mage": case "unit_mage_speed": return "unit_class_mage";
    case "unit_acolyte": case "unit_acolyte_magic": return "unit_acolyte";
    case "unit_monk": case "unit_monk_defense": return "unit_monk";
  }
}

export function fits(unit: BattleUnit, kind: Kind, pack: Pack) {
  return kindOf(unit) === kind && (!unit.weapon || unit.weapon.id === pack.classes[kind].weapon);
}

export function chooseLooks(pack: Pack, units: BattleUnit[]) {
  const result = new Map<string, { kind: Kind; look: Look }>();
  const used = new Set<Look>();
  for (const faction of ["ally", "enemy"]) {
    for (const unit of units) {
      if (unit.faction !== faction || !onBoard(unit)) continue;
      const kind = kindOf(unit);
      if (!kind || !fits(unit, kind, pack)) continue;
      const { looks } = pack.classes[kind];
      const number = (faction === "enemy" ? identity(unit).face : undefined) ?? face(unit.id);
      let i = number % looks.length;
      if (faction === "enemy") {
        if (looks.every(l => used.has(l))) looks.forEach(l => used.delete(l));
        while (used.has(looks[i])) i = (i + 1) % looks.length;
      }
      const look = looks[i];
      used.add(look);
      result.set(unit.id, { kind, look });
    }
  }
  return result;
}

const root = "/art/units/";
function once<T>(read: (path: string) => Promise<T>) {
  const files = new Map<string, Promise<T>>();
  return (path: string) => {
    if (!files.has(path)) files.set(path, read(root + path));
    return files.get(path)!;
  };
}

const json = once(async path => {
  const response = await fetch(path);
  if (!response.ok) throw Error("Sprite file unavailable");
  return response.json() as Promise<unknown>;
});
const picture = once(async path => {
  const response = await fetch(path);
  if (!response.ok) throw Error("Sprite file unavailable");
  // A bitmap stays decoded so the first canvas draw won't re-decode an <img>.
  return createImageBitmap(await response.blob());
});

export async function loadIndex() {
  const pack = await json("index.json") as Pack;
  if (pack.version !== 2) throw Error("Unknown sprite version");
  return pack;
}

export async function loadPerson(pack: Pack, kind: Kind, look: Look): Promise<Person> {
  const [sheet, legSheet, moves] = await Promise.all([
    picture(kind + "/look_" + look.id + ".webp"),
    picture(kind + "/legs_" + (look.legs ?? look.body) + ".webp"),
    json(kind + "/moves_" + look.body + ".json") as Promise<Moves>,
  ]);
  return { kind, look, sheet, legSheet, moves, legs: pack.classes[kind].bodies[look.body].legs, height: pack.body };
}

function samples(clip: Clip, progress: number, loop: boolean) {
  // A resumed game clock can deliver a frame timestamp just before the clip start.
  progress = Math.max(0, progress);
  const frame = loop ? (progress % 1) * clip.frames : Math.min(1, progress) * (clip.frames - 1);
  const a = Math.floor(frame);
  return { a, b: (a + 1) % clip.frames, t: frame - a };
}

export function blend(clip: Clip, view: View, progress: number, loop = false) {
  const { a, b, t } = samples(clip, progress, loop);
  const data = clip.v[view];
  const frame = data.slice(20 * a, 20 * a + 20);
  for (let i = 0; i < 20; i++) {
    const fraction = i === 3 || i === 10 || i === 18 ? Math.round(t) : t;
    frame[i] += (data[20 * b + i] - frame[i]) * fraction;
  }
  const grid = clip.rows?.[view];
  // A change of body also changes the heights where the cloth is pinned.
  const mix = clip.top?.[a] === clip.top?.[b] ? t : Math.round(t);
  const rows = grid?.slice(28*a, 28*a+28).map((value, i) => (value + (grid[28*b+i] - value) * mix) / 10);
  return { frame, rows, running: clip.top?.[t < .5 ? a : b] === "r" };
}

export function pathPosition(path: Tile[], clip: Clip, progress: number) {
  const { a, b, t } = samples(clip, progress, false);
  const at = clip.at!;
  const steps = path.length - 1;
  const distance = (at[a] + (at[b] - at[a]) * t) * steps / at.at(-1)!;
  const i = Math.min(steps - 1, Math.floor(distance));
  const from = path[i], to = path[i + 1];
  return {
    from, to, standing: path[Math.round(distance)],
    column: from.column + (to.column - from.column) * (distance - i),
    row: from.row + (to.row - from.row) * (distance - i),
  };
}
