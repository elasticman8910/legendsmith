import type { previewAid } from "../src/engine/core/support";
import { BurnRow, HitList, HitRow } from "./AreaHits";

export function AidPanel({ preview }: { preview: NonNullable<ReturnType<typeof previewAid>> }) {
  const { support, skill, user, hit } = preview;
  const { release, cost, speed, restored, cooldowns } = support;
  const rule = preview.result.rules.defeat_rule;
  return <div className={`attack-preview single-preview skill-preview ${preview.friendly ? "warning" : "help"}`} aria-live="polite">
    <b>{skill.name}{user !== hit && " · " + hit.name}</b>
    {skill.effect.type === "lifelink" && <div>You take half their damage. They heal for half the damage you take.</div>}
    {support.howl?.map(u => <div key={u.id}>{u.name} · Speed {u.stats.speed}</div>)}
    {support.brood?.map(t => <div key={t.column + "," + t.row}>Spiderling · column {t.column + 1}, row {t.row + 1}</div>)}
    {support.web && <div>{support.web === "pinned" ? "Pinned through the next turn · no damage"
      : support.web === "ward" ? "Spell Ward blocks Web" : hit.rune === "ice" ? "Ice rune blocks Web" : "Thick Skull blocks Web"}</div>}
    {support.hex && <>
      <div>Resistance {support.hex.before} → {support.hex.after}</div>
      {support.hex.blocked && <div>Spell Ward blocks Hexed</div>}
      <div>{support.hex.removed.length ? "Removes: " + support.hex.removed.join(", ") : "Nothing to remove"}</div>
    </>}
    {cost && <div>Costs {cost} HP · {user.hp} → {user.hp - cost}</div>}
    {restored?.map(({ unit, after, cleared }) => <div key={unit.id}>
      {unit.downed && <b>Revives</b>}
      {unit !== user && <HitRow result={preview.result} preview={{ hit: unit, damage: 0, targetHpAfter: after }} rule={rule} />}
      {!!cleared.length && <div>{unit === user ? "You · " : ""}Clears: {cleared.join(", ")}</div>}
    </div>)}
    {speed && <div>Speed {hit.stats.speed} → {speed}</div>}
    {cooldowns?.map(c => <div key={c.name}>{c.name} · {c.before || "Next turn"} → {c.after || "Ready"}</div>)}
    {release === null && <div>Out of range · fizzles</div>}
    {release && <>
      <b>Lands now · {release.skill.name}</b>
      {release.friendly && <strong>Hits your allies</strong>}
      <HitList result={preview.result} hits={release.hits} rule={rule} />
      <BurnRow result={preview.result} hits={release.hits} user={hit} rule={rule} />
    </>}
  </div>;
}
