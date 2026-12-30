import { WildDetails } from "./RoleTag";
import { itemsById, type Bag } from "../src/translate/itemRegistry";
import { label } from "../src/translate/battleWords";
import type { BattleState } from "../src/engine/core/battleState";
import type { summarizeBattle } from "../src/translate/battleSummary";

function contents(bag: Bag) {
  return bag.map(stack => itemsById.get(stack.id)!.name + " x" + stack.count).join(", ") || "None";
}

export default function BattleSummary({ state, result }: { state: BattleState; result: ReturnType<typeof summarizeBattle> }) {
  if (!result.ok) return <div role="alert">{result.error}</div>;

  const { summary } = result;
  const names = new Map(state.units.map(unit => [unit.id, label(unit.name)]));
  function displayDetail(text: string) {
    for (const unit of state.units) {
      const short = names.get(unit.id)!;
      if (short !== unit.name) text = text.replaceAll(unit.name, short);
    }
    return text;
  }
  return (
    <section className="battle-summary">
      <h3>Battle summary</h3>
      <div>{summary.turns} {summary.turns === 1 ? "turn" : "turns"}</div>
      <ul>
        {summary.key_events.map(({ unit_id, tag, detail }) => (
          <li key={tag + unit_id}>
            {tag === "objective_failed" ? displayDetail(detail) : `${names.get(unit_id)} ${displayDetail(detail)}`}
          </li>
        ))}
      </ul>
      <h4>Unit fates</h4>
      <dl>
        {state.units.filter(unit => !unit.creature && !unit.companion).map(unit => (
          <div key={unit.id}>
            <dt>{unit.name}<WildDetails unit={unit} /></dt>
            <dd>{summary.unit_fates[unit.id][0].toUpperCase() + summary.unit_fates[unit.id].slice(1)}</dd>
          </div>
        ))}
      </dl>
      <>
        <h4>{state.stash ? "Items" : "Party bag"}</h4>
        <div>Used: {contents(summary.items_used)}</div>
        <div>Left: {contents(summary.items_left)}</div>
      </>
      <details>
        <summary>Show raw summary</summary>
        <pre>{JSON.stringify(summary, null, 2)}</pre>
      </details>
    </section>
  );
}
