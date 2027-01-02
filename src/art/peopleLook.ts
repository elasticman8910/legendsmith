// What a story-screen person looks like, as data. No drawing here.
// The pictures are in public/art/people; the format is in docs/ui/PEOPLE.md.

export const personClasses = ["fighter", "scout", "guard", "mage", "acolyte", "monk"] as const;
export type PersonClass = (typeof personClasses)[number];

export const expressions = ["neutral", "happy", "delighted", "angry", "sad", "afraid", "surprised"] as const;
export type Expression = (typeof expressions)[number];

export type Rgb = [number, number, number];

export type PersonLook = {
  sex: "m" | "f";
  hair: number; // 1 to 12
  face: number; // 1 to 12
  hairColour: string; // c1 to c7
  eyes: string; // i1 to i5
  skin: string; // s1 to s5
  cls: PersonClass;
  height?: "small" | "medium" | "tall";
  frame?: "standard" | "wide";
  colour?: Rgb | null; // the nation's colour for the one cloth that takes it
  expression?: Expression;
};

export const hairColours: Record<string, Rgb> = {
  c1: [44, 36, 34], c2: [98, 66, 44], c3: [146, 92, 50], c4: [204, 164, 112],
  c5: [138, 56, 34], c6: [152, 151, 148], c7: [38, 38, 46],
};
// Skin is a tint laid over the painted skin, not a flat colour.
export const skinTones: Record<string, Rgb> = {
  s1: [1.03, 1.02, 1.01], s2: [0.97, 0.91, 0.85], s3: [0.84, 0.73, 0.63],
  s4: [0.66, 0.53, 0.44], s5: [0.53, 0.42, 0.36],
};
export const eyeColours: Record<string, Rgb> = {
  i1: [98, 62, 38], i2: [82, 112, 140], i3: [92, 112, 78], i4: [114, 118, 120], i5: [150, 104, 48],
};

const linePattern = /^v1\.(m|f)\.h(\d+)\.(c\d)\.e(\d+)\.(i\d)\.n(\d+)\.(s\d)$/;

// Reads the saved line "v1.<m|f>.h1-12.c1-7.e1-12.i1-5.n1-12.s1-5".
// A painted face is one piece, so it follows the number after "e"; "n" is not used here.
export function parseLook(line: string) {
  const found = linePattern.exec(line);
  if (!found) return null;
  const hair = Number(found[2]);
  const face = Number(found[4]);
  const known = hair >= 1 && hair <= 12 && face >= 1 && face <= 12
    && found[3] in hairColours && found[5] in eyeColours && found[7] in skinTones;
  if (!known) return null;
  return { sex: found[1] as "m" | "f", hair, face, hairColour: found[3], eyes: found[5], skin: found[7] };
}

// The costume a battle unit wears on the story screen: the one of its starting class.
export function personClass(unitKind: string): PersonClass | null {
  if (unitKind === "unit_class_mage" || unitKind.startsWith("unit_mage")) return "mage";
  for (const name of personClasses) {
    if (unitKind === "unit_" + name || unitKind.startsWith("unit_" + name + "_")) return name;
  }
  return null;
}

export const heightFactor = { small: 0.94, medium: 1, tall: 1.06 } as const;
export const wideFactor = 1.13;
