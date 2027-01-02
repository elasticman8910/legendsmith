// Puts a story-screen person together from the layer pack in public/art/people.
// Browser only: it draws on canvases. The format is in docs/ui/PEOPLE.md.
import { eyeColours, hairColours, heightFactor, skinTones, wideFactor, type PersonLook, type Rgb } from "./peopleLook";
import { bodySlices, dye, skinGain, tone } from "./peoplePaint";

const root = "/art/people/";
const topRoom = 150; // free space above the skull for tall hair

type Layer = { file: string; x: number; y: number; w: number; h: number };
type FaceLayer = Layer & { brow_ref: number | null };
type Face = FaceLayer & { adj: Rgb; chin: number; skin: Rgb; beard?: Layer & { ref: number }; expr?: Record<string, FaceLayer> };
type Hair = { ref: number; front: Layer; back?: Layer; shade?: Layer };
type Body = { file: string; w: number; h: number; cx: number; top: number; adj: number; skin: Rgb; cloth_ref: number | null };
type Half = { bodies: Record<string, Body>; faces: Record<string, Face>; hair: Record<string, Hair> };
export type PeoplePack = { version: number; skull: { m: number; f: number }; expressions: string[]; m: Half; f: Half };

export type Person = {
  canvas: HTMLCanvasElement;
  centre: number; // x of the middle of the head, in canvas pixels
  top: number; // y of the top of the skull
  eyes: number; // y of the eyes
  chin: number; // y of the chin
  skull: number; // width of the skull in canvas pixels: the measure for sizing people alike
};

let pack: Promise<PeoplePack> | undefined;
const pictures = new Map<string, Promise<ImageData>>();
const people = new Map<string, Promise<Person>>();

export function loadPack() {
  pack ??= fetch(root + "index.json").then(answer => {
    if (!answer.ok) throw new Error("people pack missing");
    return answer.json();
  });
  return pack;
}

function sheet(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function readPixels(file: string) {
  const answer = await fetch(root + file);
  if (!answer.ok) throw new Error("picture missing: " + file);
  // Colours must arrive as painted: no premultiplying, no colour conversion.
  const bitmap = await createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = sheet(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, bitmap.width, bitmap.height);
}

function pixelsOf(file: string) {
  if (!pictures.has(file)) pictures.set(file, readPixels(file));
  return pictures.get(file)!;
}

const areasOf = (file: string) => file.replace(".webp", "_areas.webp");
const copyOf = (image: ImageData) => new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);

function toCanvas(image: ImageData) {
  const canvas = sheet(image.width, image.height);
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return canvas;
}

async function dyedLayer(layer: Layer, colour: Rgb, reference: number, highlight: number) {
  const image = copyOf(await pixelsOf(layer.file));
  for (let at = 0; at < image.data.length; at += 4) {
    if (image.data[at + 3]) dye(image.data, at, colour, reference, highlight, 1);
  }
  return toCanvas(image);
}

async function paintedBody(body: Body, face: Face, look: PersonLook) {
  const image = copyOf(await pixelsOf(body.file));
  const areas = (await pixelsOf(areasOf(body.file))).data; // red: skin, green: the nation's cloth
  const tint = skinTones[look.skin];
  const gain = skinGain(face.skin, body.skin);
  const adjust: Rgb = [body.adj, body.adj, body.adj];
  const cloth = look.colour && body.cloth_ref ? look.colour : null;
  for (let at = 0; at < image.data.length; at += 4) {
    if (!image.data[at + 3]) continue;
    if (areas[at]) tone(image.data, at, adjust, tint, gain, areas[at] / 255);
    if (cloth && areas[at + 1]) dye(image.data, at, cloth, body.cloth_ref!, 0.34, areas[at + 1] / 255);
  }
  return toCanvas(image);
}

async function paintedHead(face: Face, layer: FaceLayer, hair: Hair, look: PersonLook) {
  const image = copyOf(await pixelsOf(layer.file));
  const areas = (await pixelsOf(areasOf(layer.file))).data; // red: skin, green: brows, blue: irises
  const hairColour = hairColours[look.hairColour];
  const dark = ["c1", "c6", "c7"].includes(look.hairColour);
  const brows = hairColour.map(value => value * (dark ? 1 : 0.82)) as Rgb;
  for (let at = 0; at < image.data.length; at += 4) {
    if (!image.data[at + 3]) continue;
    if (areas[at]) tone(image.data, at, face.adj, skinTones[look.skin], [1, 1, 1], areas[at] / 255);
    if (layer.brow_ref && areas[at + 1]) dye(image.data, at, brows, layer.brow_ref, 0.3, areas[at + 1] / 255);
    if (areas[at + 2]) dye(image.data, at, eyeColours[look.eyes], 94, 0.3, areas[at + 2] / 255);
  }
  if (hair.shade) await shadeHead(image, layer, hair.shade);
  return toCanvas(image);
}

// The shade the hair throws on the forehead: the head's colours times the shade picture.
async function shadeHead(head: ImageData, place: Layer, shade: Layer) {
  const picture = await pixelsOf(shade.file);
  const offsetX = Math.round(shade.x - place.x);
  const offsetY = Math.round(shade.y - place.y);
  for (let y = 0; y < picture.height; y++) {
    const headY = y + offsetY;
    if (headY < 0 || headY >= head.height) continue;
    for (let x = 0; x < picture.width; x++) {
      const headX = x + offsetX;
      if (headX < 0 || headX >= head.width) continue;
      const to = (headY * head.width + headX) * 4;
      const from = (y * picture.width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        head.data[to + channel] = head.data[to + channel] * picture.data[from + channel] / 255;
      }
    }
  }
}

async function build(look: PersonLook): Promise<Person> {
  const half = (await loadPack())[look.sex];
  const body = half.bodies[look.cls];
  const face = half.faces[String(look.face)];
  const hair = half.hair[String(look.hair)];
  if (!body || !face || !hair) throw new Error("no such person");
  // An expression is one more face layer in the same place. A face without it shows neutral.
  const wanted = look.expression && look.expression !== "neutral" ? face.expr?.[look.expression] : undefined;
  const layer: FaceLayer = wanted ?? face;
  const hairColour = hairColours[look.hairColour];
  const tall = heightFactor[look.height ?? "medium"];
  const wide = look.frame === "wide" ? wideFactor : 1;
  const chin = body.top + face.chin + 3;

  const canvas = sheet(body.w, Math.round(chin + (body.h - chin) * tall) + topRoom);
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  const top = body.top + topRoom;
  const put = (picture: HTMLCanvasElement, at: Layer) =>
    context.drawImage(picture, Math.round(body.cx + at.x), Math.round(top + at.y));

  // Order: hair behind, body, head, beard, hair in front.
  if (hair.back) put(await dyedLayer(hair.back, hairColour, hair.ref, 0.3), hair.back);
  const painted = await paintedBody(body, face, look);
  for (const slice of bodySlices(body.w, body.h, body.cx, chin, tall, wide)) {
    context.drawImage(painted, 0, slice.fromY, body.w, slice.fromHeight, slice.toX, slice.toY + topRoom, slice.toWidth, slice.toHeight);
  }
  put(await paintedHead(face, layer, hair, look), layer);
  if (face.beard) put(await dyedLayer(face.beard, hairColour, face.beard.ref, 0.34), face.beard);
  put(await dyedLayer(hair.front, hairColour, hair.ref, 0.3), hair.front);

  const skull = (await loadPack()).skull[look.sex];
  return { canvas, centre: body.cx, top, eyes: top + 0.58 * face.chin, chin: chin + topRoom, skull };
}

// One person, built once and kept. Ask again with the same look and the same canvas comes back.
export function person(look: PersonLook) {
  const key = JSON.stringify(look);
  if (!people.has(key)) {
    const made = build(look);
    made.catch(() => people.delete(key)); // a failed build may be tried again
    people.set(key, made);
  }
  return people.get(key)!;
}
