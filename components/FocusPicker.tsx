import { growthStep, type Focus, type Stat } from "../src/engine/core/focus";

export const statNames = {
  hp: "HP", attack: "Attack", magic: "Magic", defense: "Defense", resistance: "Resistance", speed: "Speed",
};

export function growthLabel(stat: Stat, focus: Focus) {
  const rate = growthStep(stat, focus);
  return rate === 6 ? "+10%" : rate === 5 ? "+8.3%" : "+6.7%";
}

export function toggleFocus(focus: Focus, stat: Stat): Focus {
  if (focus.includes(stat)) return focus.length === 1 ? focus : focus.filter(key => key !== stat);
  return focus.length === 2 ? focus : [...focus, stat];
}

export type FocusEditor = {
  trained?: boolean;
  focus: Focus;
  change: (focus: Focus) => void;
};

const order: Stat[] = ["attack", "defense", "magic", "resistance", "speed", "hp"];

export function FocusPicker({ preset, focus, change, trained }: FocusEditor & { preset: Focus }) {
  return <section className="focus-picker" aria-label="Focus">
    <div>
      <div>
        <h2>Focus</h2>
        {trained && <p>A new focus counts from the next level. Stats already gained stay.</p>}
        <p>Pick one stat or two. Two stats share the bonus.</p>
      </div>
      <button onClick={() => change(preset)}>Reset</button>
    </div>
    {order.map(stat => {
      const next = toggleFocus(focus, stat);
      return <button key={stat} role="checkbox" aria-label={statNames[stat]} aria-checked={focus.includes(stat)}
        disabled={next === focus} onClick={() => change(next)}>
        <span aria-hidden="true" />{statNames[stat]}
        <b>{growthLabel(stat, focus)}</b>
      </button>;
    })}
  </section>;
}
