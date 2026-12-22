import type { previewArea } from "../src/engine/core/area";
import type { BattleRules, BattleUnit } from "../src/engine/core/battleState";
import { Badge } from "./BattleIcon";

const defeatWord = { downed: "Downed", fainted: "Fainted", death: "Defeated" };
export type DefeatRule = BattleRules["defeat_rule"];

type Hit = { hit: BattleUnit; damage: number; secondDamage?: number; targetHpAfter: number };

export function HitRow({ preview, rule, own }: { preview: Hit; rule: DefeatRule; own?: boolean }) {
  const { hit, targetHpAfter: hp, damage, secondDamage } = preview;
  const gain = hp - hit.hp;
  const change = damage ? "−" + damage + (secondDamage ? " −" + secondDamage : "")
    : gain ? "+" + gain : "0";
  const width = (amount: number) => amount / hit.maxHp * 100 + "%";
  return <div className="hit-row">
    <Badge unit={hit} />
    <div className="hit-details">
      <div className="hit-values">
        <b className={own ? "own-hit" : undefined}>{hit.name}{own && " (yours)"}</b>
        <span>{hit.hp} → {hp}{hp === 0 && " " + defeatWord[rule]}
          <strong className={gain > 0 ? "gain" : undefined}>{change}</strong>
        </span>
      </div>
      <div className="damage-bar" aria-hidden="true">
        <span style={{ width: width(Math.min(hit.hp, hp)) }} />
        <span className={gain > 0 ? "gain" : undefined} style={{ width: width(Math.abs(gain)) }} />
      </div>
    </div>
  </div>;
}

export function AreaHits({ preview }: { preview: NonNullable<ReturnType<typeof previewArea>> }) {
  if (!preview.hits.length) return null;
  return <section className="panel area-hits" aria-label="Units hit">
    {preview.skill.channel && <h3>Standing in the area now</h3>}
    <HitList hits={preview.hits} rule={preview.result.rules.defeat_rule} />
  </section>;
}

export function HitList({ hits, rule }: { hits: (Hit & { friendly: boolean })[]; rule: DefeatRule }) {
  return [...hits].sort((a, b) => Number(a.friendly) - Number(b.friendly)
    || a.hit.row - b.hit.row || a.hit.column - b.hit.column)
    .map(hit => <HitRow key={hit.hit.id} preview={hit} own={hit.friendly} rule={rule} />);
}
