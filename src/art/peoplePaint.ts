// Colouring a painted layer, pixel by pixel. Pure functions on pixel arrays, so they can be tested without a browser.
import type { Rgb } from "./peopleLook";

type Pixels = Uint8ClampedArray | number[];

const warmLight: Rgb = [255, 240, 214];

function brightness(pixels: Pixels, at: number) {
  return 0.3 * pixels[at] + 0.59 * pixels[at + 1] + 0.11 * pixels[at + 2];
}

// Gives the pixel the colour and keeps its shading: darker than the reference stays a darker shade of the colour,
// brighter goes toward warm light. "weight" from 0 to 1 says how much of the pixel changes.
export function dye(pixels: Pixels, at: number, colour: Rgb, reference: number, highlight: number, weight: number) {
  const level = brightness(pixels, at) / reference;
  for (let channel = 0; channel < 3; channel++) {
    const shaded = level < 1
      ? colour[channel] * Math.pow(Math.max(level, 0), 0.95)
      : colour[channel] + (warmLight[channel] - colour[channel]) * Math.min(Math.max((level - 1) * highlight, 0), 0.75);
    pixels[at + channel] = pixels[at + channel] * (1 - weight) + shaded * weight;
  }
}

// Tints painted skin. Dark lines in the skin keep their own colour, so faces stay readable on dark skin.
export function tone(pixels: Pixels, at: number, adjust: Rgb, tint: Rgb, gain: Rgb, weight: number) {
  const lit = Math.min(brightness(pixels, at) / 95, 1);
  for (let channel = 0; channel < 3; channel++) {
    const toned = pixels[at + channel] * adjust[channel] * (tint[channel] * lit + 1 - lit) * gain[channel];
    pixels[at + channel] = pixels[at + channel] * (1 - weight) + toned * weight;
  }
}

// The body's skin follows the face that is set on it.
export function skinGain(face: Rgb, body: Rgb): Rgb {
  return [0, 1, 2].map(channel => Math.min(Math.max(face[channel] / body[channel], 0.72), 1.3)) as Rgb;
}

export type Slice = { fromY: number; fromHeight: number; toX: number; toY: number; toWidth: number; toHeight: number };

// How the body picture is laid down: as painted down to the chin; below it taller or shorter and,
// for the wide frame, wider. The widening grows over a short ramp so the neck does not jump.
export function bodySlices(width: number, height: number, centre: number, chin: number, tall: number, wide: number): Slice[] {
  if (tall === 1 && wide === 1) return [{ fromY: 0, fromHeight: height, toX: 0, toY: 0, toWidth: width, toHeight: height }];
  const slices: Slice[] = [{ fromY: 0, fromHeight: chin, toX: 0, toY: 0, toWidth: width, toHeight: chin }];
  const ramp = 45;
  const step = 3;
  let y = chin;
  while (y < height) {
    const size = y < chin + ramp ? Math.min(step, height - y) : height - y;
    const factor = 1 + (wide - 1) * Math.min((y + size / 2 - chin) / ramp, 1);
    slices.push({
      fromY: y, fromHeight: size,
      toX: centre - centre * factor, toY: chin + (y - chin) * tall,
      toWidth: width * factor, toHeight: size * tall + 0.6, // a sliver of overlap hides the seams
    });
    y += size;
  }
  return slices;
}
