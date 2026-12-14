import type { BattleState } from "../src/engine/core/battleState";
import { summarizeBattle } from "../src/translate/battleSummary";

export default function BattleSummary({ state }: { state: BattleState }) {
  const result = summarizeBattle(state);
  if (!result.ok) return <div role="alert">{result.error}</div>;

  const { summary } = result;
  const names = new Map(state.units.map(unit => [unit.id, unit.name]));
  return (
    <section className="battle-summary">
      <h3>Battle summary</h3>
      <div>{summary.turns} {summary.turns === 1 ? "turn" : "turns"}</div>
      <ul>
        {summary.key_events.map(({ unit_id, tag, detail }) => (
          <li key={tag + unit_id}>
            {tag === "objective_failed" ? detail : `${names.get(unit_id)} ${detail}`}
          </li>
        ))}
      </ul>
      <h4>Unit fates</h4>
      <dl>
        {state.units.map(unit => (
          <div key={unit.id}>
            <dt>{unit.name}</dt>
            <dd>{summary.unit_fates[unit.id].replaceAll("_", " ")}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Show raw summary</summary>
        <pre>{JSON.stringify(summary, null, 2)}</pre>
      </details>
    </section>
  );
}
