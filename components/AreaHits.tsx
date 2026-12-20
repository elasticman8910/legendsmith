import type { previewArea } from "../src/engine/core/area";
import { Badge } from "./BattleIcon";

const defeatWord = { downed: "Downed", fainted: "Fainted", death: "Defeated" };

export function AreaHits({ preview }: { preview: NonNullable<ReturnType<typeof previewArea>> }) {
  if (!preview.hits.length) return null;
  const hits = [...preview.hits].sort((a, b) =>
    Number(a.friendly) - Number(b.friendly) || a.hit.row - b.hit.row || a.hit.column - b.hit.column);
  return <section className="panel area-hits" aria-label="Units hit">
    {preview.skill.channel && <h3>Standing in the area now</h3>}
    {hits.map(({ hit, friendly, damage, targetHpAfter }) => (
      <div className="hit-row" key={hit.id}>
        <Badge unit={hit} />
        <div className="hit-details">
          <div className="hit-values">
            <b className={friendly ? "own-hit" : undefined}>{hit.name}{friendly && " (yours)"}</b>
            <span>{hit.hp} → {targetHpAfter}{targetHpAfter === 0 && " " + defeatWord[preview.result.rules.defeat_rule]}
              <strong>−{damage}</strong>
            </span>
          </div>
          <div className="damage-bar" aria-hidden="true">
            <span style={{ width: targetHpAfter / hit.maxHp * 100 + "%" }} />
            <span style={{ width: (hit.hp - targetHpAfter) / hit.maxHp * 100 + "%" }} />
          </div>
        </div>
      </div>
    ))}
  </section>;
}
