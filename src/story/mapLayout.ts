import { daysBetween, neighbours, startPlace, storyPlaces } from "./places";
import type { Story } from "./schema";

export type Position = { id: string; column: number; row: number };
type Place = NonNullable<Story["places"]>[number];

// Three lanes leave room for a name even at 320 px. Extend the rows when
// several places lie in the same direction, without recentering old pins.
export function layout(story: Story, saved: Position[] = []) {
  const start = startPlace(story);
  if (!start) return [];
  const places = storyPlaces(story);
  const map: Position[] = [];
  const occupied = (column: number, row: number) => map.some(p => p.column === column && p.row === row);
  for (const p of saved) {
    if (places.some(place => place.id === p.id) && !map.some(old => old.id === p.id)
      && !occupied(p.column, p.row)) map.push(p);
  }
  if (map.length === places.length) return map;
  const order = places.filter(p => !map.some(old => old.id === p.id));
  const distance = new Map(order.map(p => [p.id, daysBetween(story, start.id, p.id)!]));
  order.sort((a,b) => distance.get(a.id)! - distance.get(b.id)!);
  for (const place of order) {
    const near = neighbours(story, place.id).flatMap(n => map.filter(p => p.id === n.id));
    map.push(position(place, occupied, near));
  }
  return map;
}

function position(place: Place, occupied: (col: number, row: number) => boolean, near: Position[]) {
  const d = place.direction ?? "";
  const side = d.includes("e") ? 1 : d.includes("w") ? -1 : 0;
  const vertical = d.includes("n") ? -1 : d.includes("s") ? 1 : 0;
  let score = Infinity;
  let best = { id: place.id, column: 0, row: 0 };
  for (let offset = 0; offset <= 12; offset++) {
    for (const row of offset ? [-offset, offset] : [0]) {
      if (vertical && Math.sign(row) !== vertical) continue;
      for (const column of [0, -1, 1]) {
        if (d && column !== side || occupied(column, row)) continue;
        const links = near.reduce((sum,p) => sum + Math.hypot(column - p.column, row - p.row), 0);
        const cost = links + offset * (vertical ? 2 : .16) + Math.abs(column) * .25;
        if (cost < score) {
          score = cost;
          best = { id: place.id, column, row };
        }
      }
    }
  }
  return best;
}
