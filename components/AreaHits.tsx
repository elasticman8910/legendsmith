import type { previewArea } from "../src/engine/core/area";
import { releasePreview } from "../src/engine/core/channel";
import { flightText, hitChange } from "../src/translate/battleWords";
import type { BattleState, BattleRules, BattleUnit, ImpactExtras } from "../src/engine/core/battleState";
import { elementNames } from "../src/engine/core/creatures";
import { answerNotes, runeNotes } from "./runeText";
import { ShieldNote } from "./Shield";
import { chillNames } from "../src/engine/core/ice";
import { Badge } from "./BattleIcon";

const defeatWord = { easy: "goes down", downed: "Downed", fainted: "Fainted", death: "Defeated" };
export type DefeatRule = BattleRules["defeat_rule"];

type Hit = ImpactExtras & { steady?: number; pierced?: number; edge?: number; swordEdge?: number; retaliate?: number; hit: BattleUnit; damage: number; secondDamage?: number; unshieldedDamage?: number; targetHpAfter: number };

export function HitRow({ preview, rule, own, path, result }: { result?: BattleState; preview: Hit; rule: DefeatRule; own?: boolean; path?: boolean }) {
  const { hit, targetHpAfter: hp, damage, secondDamage } = preview;
  const gain = hp - hit.hp;
  const flight = flightText(result, hit.id);
  const total = damage + (preview.iceDamage ?? preview.addedDamage ?? 0)
    + (secondDamage ?? 0) + (preview.secondIceDamage ?? preview.secondAddedDamage ?? 0);
  const change = gain > 0 ? "+" + gain
    : preview.immune ? "Immune" + (secondDamage ? " −" + secondDamage : "")
    : damage ? hitChange(preview) : "0";
  const width = (amount: number) => amount / hit.maxHp * 100 + "%";
  return <div className="hit-row">
    <Badge unit={hit} />
    <div className="hit-details">
      <div className="hit-values">
        <b className={own ? "own-hit" : undefined}>{hit.name}{own && " (yours)"}</b>
        <span style={flight || secondDamage ? { whiteSpace: "normal" } : undefined}>{hit.hp} → {hp}{hp === 0 && " " + (hit.creature ? "Vanishes" : defeatWord[rule])}
          {(!preview.statusOnly && (!preview.cleansed || gain > 0)) &&
            <strong className={gain > 0 ? "gain" : undefined}>{preview.iceDamage || preview.addedDamage ? "−" + total : change}</strong>}
          {flight}
        </span>
      </div>
      {preview.strikes && preview.strikes.length > 2 && <div>
        {preview.bleedHits && preview.strikes.every(n => n === preview.strikes![0])
          ? preview.strikes[0] + " × " + preview.strikes.length : preview.strikes.join(" + ")}
      </div>}
      {preview.bleedHits && <div className="own-hit">+{preview.bleedHits} Bleed</div>}
      {preview.challenged && <div>Challenged</div>}
      {preview.focus && <div className="magic-note">{preview.focus}</div>}
      {preview.prayer && !own && <div>{hit.faction === "enemy" ? "Enemy · " : ""}Heals +{gain}</div>}
      {preview.cleansed && <div className="gain">Cleansed</div>}
      {!!preview.cleared?.length && <div>{preview.cleansed || gain > 0 ? "Clears: " : "Removes: "}{preview.cleared.join(", ")}</div>}
      {preview.packBonus && <div>Pack Tactics +{preview.packBonus * 100}%</div>}
      {preview.stoopBonus && <div>Stoop +{preview.stoopBonus * 100}%</div>}
      {preview.weakened && <div>Weakened · −{preview.weakened * 100}% damage through next turn</div>}
      {preview.steady !== undefined && <div>Steady Aim +{preview.steady * 100}%</div>}
      {preview.pierced && <div>Pierced {preview.pierced * 100}%</div>}
      {preview.edge && <div className="magic-note">{path && "Fire · "}Arcane Edge +{preview.edge * 100}%</div>}
      {preview.swordEdge && <div className="magic-note">Sword · Arcane Edge +{preview.swordEdge * 100}%</div>}
      {preview.retaliate && <div className="magic-note">Retaliate +{preview.retaliate * 100}%</div>}
      {preview.shared && <div className="gain">Linked · {total} + {preview.shared.damage + (preview.shared.second ?? 0)} to {preview.shared.name}</div>}
      {preview.sharedBack && <div>Linked · {preview.sharedBack.damage} back to {preview.sharedBack.name}</div>}
      {preview.warded && <div className="magic-note">Spell Ward</div>}
      {preview.silenced && <div className="magic-note">Silenced</div>}
      {preview.holdFast && <div className="magic-note">{preview.hit.skills.find(s => s.effect.type === "hold_fast")?.name}</div>}
      {preview.earthDamage !== undefined && <div className="magic-note">{damage - preview.earthDamage} + {preview.earthDamage || "Immune to"} Earth</div>}
      {path && <div className="magic-note">{preview.immune ? "Immune" : damage} Fire{secondDamage && " + " + secondDamage + " sword"}<ShieldNote amount={preview.unshieldedDamage} /></div>}
      {preview.addedDamage && preview.imbue && <div className="magic-note">{damage} physical + {preview.addedDamage} {elementNames[preview.imbue]}
        {secondDamage && <div>{secondDamage} physical{preview.secondAddedDamage && ` + ${preview.secondAddedDamage} ${elementNames[preview.imbue]}`}</div>}</div>}
      {runeNotes(preview).map(note => <div key={note} className="magic-note">{note}</div>)}
      {preview.immuneIce && <div className="ice-note">Ice · Immune</div>}
      {preview.dazzles && <div className="magic-note">Dazzles</div>}
      {preview.blinds && <div>Blinds</div>}
      {preview.extendsDazzle && <div>Dazzled · 2 turns</div>}
      {preview.conduct?.map(g => <div key={g.targetId} className="ice-note">Conduct: {g.name} +{g.amount}</div>)}
      {preview.melt && <div className="magic-note">Melt +{preview.melt}%</div>}
      {preview.iceDamage && <div className="ice-note">{damage} physical + {preview.iceDamage} magic
        {secondDamage && <div>{secondDamage} physical{preview.secondIceDamage && ` + ${preview.secondIceDamage} magic`}</div>}</div>}
      {preview.chillHits && <div className="ice-note">{preview.statusOnly ? "+" + preview.chillHits + " Chill" : preview.chillHits === 2 ? "+1 Chill · +1 Chill" : "+1 Chill"}
        {hp > 0 && " · " + chillNames[Math.min(3, (hit.chill ?? 0) + preview.chillHits)]}</div>}
      <div className="damage-bar" aria-hidden="true">
        <span style={{ width: width(Math.min(hit.hp, hp)) }} />
        <span className={gain > 0 ? "gain" : undefined} style={{ width: width(Math.abs(gain)) }} />
      </div>
    </div>
  </div>;
}

export function BurnRow({ hits, user, rule, result }: { result?: BattleState; hits: Hit[]; user: BattleUnit; rule: DefeatRule }) {
  const burn = hits.reduce((total, hit) => total + (hit.burn ?? 0), 0);
  if (!burn) return null;
  const melt = hits.find(hit => hit.burnMelt)?.burnMelt;
  const hp = hits.reduce((hp, h) => h.burnHeld ? 1 : Math.max(0, hp - (h.burn ?? 0)), user.hp);
  return <div className="burn-preview">
    <b>You take {burn} back</b>
    {[...new Set(hits.flatMap(answerNotes))].map(note => <div key={note}>{note}</div>)}
    {hits.some(h => h.burnBlinds) && <div>Blinds</div>}
    {melt && <div className="magic-note">Melt +{melt}%</div>}
    <HitRow result={result} rule={rule} preview={{ hit: user, damage: burn, targetHpAfter: hp, holdFast: hits.find(h => h.burnHeld)?.burnHeld }} />
  </div>;
}

// A channel start spends the action. Its displayed hits describe a release
// at current positions, so project its exits using that same release.
export function areaResult(preview: NonNullable<ReturnType<typeof previewArea>>) {
  const { result, skill, user } = preview;
  if (skill.channel && result.exit_triggers.length) {
    const caster = result.units.find(u => u.id === user.id);
    if (caster?.channel) return releasePreview(result, caster)?.result ?? result;
  }
  return result;
}

export function AreaHits({ preview }: { preview: NonNullable<ReturnType<typeof previewArea>> }) {
  if (!preview.hits.length) return null;
  const result = areaResult(preview);
  return <section className="panel area-hits" aria-label="Units hit">
    {preview.skill.channel && <h3>Standing in the area now</h3>}
    {"rush" in preview ? preview.hits.map(h =>
      <HitRow result={result} key={h.hit.id} preview={h} rule={preview.result.rules.defeat_rule} own={h.friendly} />)
      : <HitList result={result} path={preview.skill.area?.shape === "path"} hits={preview.hits} rule={preview.result.rules.defeat_rule} />}
    <BurnRow result={result} hits={preview.hits} user={preview.user} rule={preview.result.rules.defeat_rule} />
  </section>;
}

export function HitList({ hits, rule, path, result }: { result?: BattleState; path?: boolean; hits: (Hit & { friendly: boolean })[]; rule: DefeatRule }) {
  return [...hits].sort((a, b) => Number(a.friendly) - Number(b.friendly)
    || a.hit.row - b.hit.row || a.hit.column - b.hit.column)
    .map(hit => <HitRow result={result} key={hit.hit.id} preview={hit} own={hit.friendly && !hit.cleansed} path={path} rule={rule} />);
}
