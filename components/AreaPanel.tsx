import type { Skill } from "../src/translate/skillRegistry";
import { rubbleAt } from "../src/engine/core/rubble";
import { crossReach, type previewArea } from "../src/engine/core/area";
import { countdownText } from "./ChannelPanels";
import { cooldownText } from "./BattleSkills";
import { ShieldNote } from "./Shield";
import { areaResult } from "./AreaHits";
import { hitChange, flightText, channelText, castText, useText, label } from "../src/translate/battleWords";

export default function AreaPanel({ skill, preview, chooseSide }: {
  chooseSide?: (side: "left" | "right") => void;
  skill: Skill; preview: ReturnType<typeof previewArea>;
}) {
  if (!preview) return <div className="attack-preview">{skill.name}<br />Choose a marked tile.</div>;
  const { user, hits, result } = preview;
  const edge = skill.area?.shape === "front" ? user.edge?.weapon : user.edge?.spell;
  const emptyBoost = !hits.length && edge && <div>Arcane Edge +{edge * 100}%</div>;
  if ("blink" in preview) return <div className="attack-preview area-preview">
    <b>Blink Strike · {preview.blink.back ? "Backstab" : "Land on gold"}</b>
    <div>Tap an outlined square to appear there.{preview.blink.choices.some(t => t.back) && " B marks the back."}</div>
  </div>;
  if ("rush" in preview) return <div className="attack-preview area-preview">
    <b>Stop on gold · {preview.rush.pushes.some(p => p.blocked) ? "Blocked push" : "Pushes in teal"}</b>
    <div>{hits.map(h => <span key={h.hit.id} className={h.friendly ? "own-hit" : ""}>
      {label(h.hit.name)} {hitChange(h)}{flightText(result, h.hit.id)}
    </span>)}</div>
    {preview.friendly && <div className="own-hit">Your units will be hit</div>}
    <div className="actions">{(["left", "right"] as const).map(side =>
      <button key={side} aria-pressed={preview.rush.side === side} className={preview.rush.side === side ? "primary" : ""}
        onClick={() => chooseSide?.(side)}>Shove {side}</button>)}</div>
  </div>;
  if (skill.area?.shape === "whirlwind") return <div className="attack-preview area-preview">
    <b>Whirlwind · Land on gold · {hits.length} hit</b>
    <div>{skill.description}</div>
    {preview.friendly && <div className="own-hit">Your units will be hit</div>}
  </div>;
  if ("leap" in preview) return <div className="attack-preview area-preview">
    <b>Pounce · Land on gold</b><br />{preview.leap.targets.length > 1 ? "Tap a marked enemy to choose" : "Strike " + hits[0].hit.name}
  </div>;
  if ("ride" in preview) {
    const push = preview.ride.push;
    const falls = skill.area?.shape === "ride_through" && result.units.find(u => u.id === user.id)?.hp === 0;
    return <div className="attack-preview area-preview" aria-live="polite">
      {skill.id === "gore" && hits.length > 1 && <div>Rampage · second hit at half damage</div>}
      <b>{skill.name} · {falls ? "Fall on gold" : "Stop on gold"}</b>{push && (push.blocked ? " · Push blocked" : " · Push to teal")}
      {preview.friendly && <div className="own-hit">Your units will be hit</div>}
    </div>;
  }
  if (skill.effect.type === "challenge") return <div className="attack-preview area-preview">
    <b>{skill.name} · within {skill.area?.shape === "radius" && skill.area.size} squares</b>
    <div>{hits.length ? hits.map(h => label(h.hit.name) + (h.warded ? " (Spell Ward)" : "")).join(", ") : "No enemies in reach"}</div>
  </div>;
  if (skill.channel) {
    const projected = areaResult(preview);
    const pending = result.units.find(u => u.id === user.id)?.channel;
    const target = "follow" in preview && result.units.find(u => u.id === preview.follow);
    return <div className="attack-preview area-preview channel-info" aria-live="polite">
      <b>{channelText(user.name, skill.name, target ? label(target.name) : undefined, target && target.id === user.id)}</b>
      {pending?.opponentTurns && <div>{countdownText(result, user, pending.remaining)}</div>}
      {hits[0]?.focus && <b>{hits[0].focus}</b>}
      {skill.effect.type === "prayer" ? <div>Follows the Priest · heals and cleanses enemies too</div> :
      <div>In the area now: {hits.length ? hits.map(({hit, damage, secondDamage, strikes, friendly, immune}) =>
        <span key={hit.id} className={friendly && !skill.cleanse ? "own-hit" : ""}>
          {label(hit.name)} {immune ? "Immune" : friendly && skill.cleanse ? "Cleansed" : hitChange({ damage, secondDamage, strikes })}{flightText(projected, hit.id)}
        </span>
      ) : "no one"}</div>}
    </div>;
  }
  if ("plan" in preview && preview.plan) {
    const { plan } = preview;
    return <div className="attack-preview area-preview" aria-live="polite">
      <b>{plan.blocked ? "Stopped by rubble" : plan.stoppedBy ? "Stopped by " + plan.stoppedBy.name :
        skill.name + (plan.landing ? " · Choose a landing square" : " · Fire")}</b>
      {emptyBoost}
      <div>{plan.stoppedBy || plan.blocked ? "Stops on the gold square" : plan.landing
        ? "Gold marks your landing" : "Cast without moving"}{!hits.length && " · Hits no one"}</div>
      {preview.friendly && <div className="own-hit">Your units will be hit</div>}
    </div>;
  }
  if (skill.area?.shape === "wall" && "event" in preview) {
    const count = preview.event.tiles.filter(t => rubbleAt(result, t)).length;
    return <div className="attack-preview area-preview" aria-live="polite">
      <b>{skill.name} · {hits.length} hit · Rubble on {count} {count === 1 ? "square" : "squares"}</b>
      {"payment" in preview && <div>{preview.payment.owner.name} HP {preview.payment.owner.hp} → {preview.payment.hpAfter} · Cost {preview.payment.cost} HP</div>}
      {preview.friendly && <div className="own-hit">Your units will be hit</div>}
    </div>;
  }
  if ("payment" in preview) {
    const { owner, hpAfter, cost } = preview.payment;
    return <div className="attack-preview area-preview" aria-live="polite">
      <b>{castText(user.name, skill.name, hits.length)}</b>
      {skill.sacrifice && <div className="own-hit">{user.form ? "The Summoner will be downed" : "The creature will be destroyed"}</div>}
      <div>{owner.name} HP {owner.hp} → {hpAfter} · Cost {cost} HP</div>
      {preview.friendly && <div className="own-hit">Your units will be hit</div>}
    </div>;
  }
  const reach = crossReach(skill, user.weapon, user.dazzled);
  const facing = "event" in preview && preview.event.facing;
  return <div className="attack-preview area-preview" aria-live="polite">
    <b>{facing ? useText(user.name, skill.name) + ", facing " + facing : castText(user.name, skill.name, hits.length)}{reach && " · " + reach}</b>
    {hits[0]?.focus && <b>{hits[0].focus}</b>}
    {emptyBoost}
    {facing && !hits.length && <div>Hits no one</div>}
    <div>{hits.map(({ hit, friendly, damage, secondDamage, strikes, immune, unshieldedDamage }) => {
      const after = result.units.find(u => u.id === hit.id)!;
      let effect = "";
      if (after.downed || after.saved) effect = after.downCount === undefined ? " · goes down" : " · down";
      if (after.defeated) effect = result.rules.defeat_rule === "fainted" ? " · defeated" : " · dead";
      return <span key={hit.id} className={friendly ? "own-hit" : ""}>
        {label(hit.name)} {immune ? "Immune" : hitChange({ damage, secondDamage, strikes })}{effect}{flightText(result, hit.id)}{friendly && " (yours)"}<ShieldNote amount={unshieldedDamage} />
      </span>;
    })}</div>
    {facing && <div>{cooldownText(skill.cooldown)}</div>}
  </div>;
}
