import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Landscape, Sign } from "../components/camp/Map";
import travel from "../data/travel.json";
import { placesSchema } from "../src/story/places";

test.each(placesSchema.element.shape.kind.options)("%s has road lines, a picture, a sign and terrain", kind => {
  expect(travel[kind]).toHaveLength(3);
  expect(travel[kind].every(line => line.trim())).toBe(true);
  expect(readFileSync(`public/art/places/kind_${kind}.svg`, "utf8")).toContain("<svg");
  expect(renderToStaticMarkup(<Sign name={kind} />)).toMatch(/<path d="M/);
  expect(renderToStaticMarkup(<Landscape kind={kind} />)).toMatch(/<path [^>]*d="[Mm]/);
});
