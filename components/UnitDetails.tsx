import { gearPieces } from "../src/translate/gear";
import { unitClass } from "../src/translate/unitNames";
import { RoleTag } from "./RoleTag";
import { skillDescription } from "../src/engine/core/area";
import { hasHide } from "../src/engine/core/beasts";
import { horsemanship } from "../src/engine/core/riding";
import { bloodrage } from "../src/engine/core/hybridStrikes";
import { shieldNames, shieldRules, runeEffect } from "./runeText";
import { devotionPercent, judgmentCap } from "../src/engine/core/paladin";
import { elementNames, creatures, ownerOf } from "../src/engine/core/creatures";
import { frozenSpin, moveLeft } from "../src/engine/core/ice";
import { steadyAim } from "../src/engine/core/aim";
import { itemsById } from "../src/translate/itemRegistry";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import { label, objectName } from "../src/translate/battleWords";
import { recoveryAmount, tether } from "../src/engine/core/status";
import { effectiveDefense, effectiveResistance } from "../src/engine/core/combat";
import { Badge } from "./BattleIcon";

type Props = {
  unit: BattleUnit;
  inspecting: boolean;
  state?: BattleState;
  phase?: BattleState["phase"];
  actions?: string;
  ride?: () => void;
};

export function EnemySkillCaption() {
  return <small style={{ fontSize: 12, color: "var(--muted)" }}>{"From this unit's side: 'you' is this unit."}</small>;
}

export function CarriedItems({ unit }: { unit: BattleUnit }) {
  if (!unit.slots) return null;
  return <div>Items: {unit.slots.map(id => id ? itemsById.get(id)!.name : "Empty").join(" · ")}</div>;
}

function title(word: string) {
  return word === "hp" ? "HP" : word[0].toUpperCase() + word.slice(1);
}

function WornGear({ unit }: { unit: BattleUnit }) {
  if (!unit.gear) return null;
  return gearPieces(unit.gear, unit.level!, unit.weapon?.id).map(({ grade, kind, element, gains }) => {
    const piece = kind === "weapon" || kind === "armor" ? kind : title(kind);
    return <div key={kind}>{title(grade)} {element && title(element) + " "}{piece}
      {Object.entries(gains).map(([stat, amount]) => " · " + title(stat) + " +" + amount.toFixed(1))}
    </div>;
  });
}

export function UnitDetails({ unit, inspecting, phase, actions, state, ride }: Props) {
  const { attack, magic, speed, range } = unit.stats;
  const percent = devotionPercent(unit);
  const showLevel = !!unit.wild || (unit.level ?? 1) > 1 || unit.companion?.kind === "horse";
  const peers = state?.units.filter(u => unit.lifelink === u.id || u.lifelink === unit.id);
  const owner = state && unit.creature && ownerOf(state, unit);
  const bodies = state ? creatures(state, unit.id) : [];
  const element = (unit.form ?? unit.creature)?.element;
  const elementName = element && elementNames[element];
  const name = unit.form ? unit.name + " · " + elementName + " form" : showLevel || unit.creature ? unit.name : label(unit.name);
  const details = <>
    <Badge unit={unit} />
    <div className="unit-details">
      <div className={unit.companion || unit.creature || unit.form ? "unit-heading bound" : showLevel ? "unit-heading leveled" : "unit-heading"}>
        <span>{inspecting && !showLevel && !unit.companion ? "Inspecting " + objectName(name) : name}</span>
        <RoleTag unit={unit} />
        {showLevel && ` · Lv ${unit.level}`} · HP {unit.hp}/{unit.maxHp}{owner && " · Bound to " + owner.name}
        {unit.companion && " · belongs to " + state?.units.find(u => u.id === unit.companion?.ownerId)?.name}
      </div>
      <div className="unit-stats">
        Atk <b>{attack}</b> · Def <b>{effectiveDefense(unit)}</b> · Mag <b>{owner?.stats.magic ?? magic}</b> · Res <b>{effectiveResistance(unit)}</b><br />
        Spd <b>{unit.haste ? Math.round(unit.haste.base) + " + " + (speed - Math.round(unit.haste.base)) : speed}</b> · Move <b>{unit.companion?.mountOnly ? unit.stats.move : moveLeft(unit)}</b> · Range <b>{range}</b>{unit.weapon && " · " + unit.weapon.name}
      </div>
      {unit.canRide && <div>{unit.mounted ? "Mounted · +1 Move" : "On foot"}{horsemanship(unit) && " · free to mount"}{" "}
        {ride && <button className="ride-choice" onClick={ride}>{unit.mounted ? "Dismount" : "Mount"}</button>}
      </div>}
      {element && <div>Attacks with {elementName} · range {range} · Leash {(unit.form ?? unit.creature)?.leash}</div>}
      {bodies.map(body => <div key={body.id}>{body.name} · HP {body.hp}/{body.maxHp}</div>)}
      {!unit.form && <CarriedItems unit={unit} />}
      {actions && <div className="remaining">{actions}{unit.hasMoved && " · Moved"}</div>}
      <div>{showLevel && inspecting && "Inspecting · "}Facing {unit.facing}</div>
      {!!peers?.length && <div className="gain">Linked · {peers.map(u => u.name).join(", ")}</div>}
      {unit.haste && <div className="magic-note">Haste</div>}
      {unit.quickening && <div className="gain">Quickening · +{unit.quickening} Move</div>}
      {unit.bleed && <div className="own-hit">Bleed ×{unit.bleed} · loses {unit.bleed * 5}% of max HP each turn · any heal stops it</div>}
      {unit.creature && !unit.creature.element && <div>{unit.skills.map(s => s.name).join(" · ")}</div>}
      {unit.wild && <div>{unit.wild.leader && "Leader · "}{unitClass(unit)} · {unit.skills.map(s => s.name).join(" · ")}</div>}
      {unit.companion && !unit.companion.mountOnly && <div>{unit.skills.map(s => s.name).join(" · ")}</div>}
      {unit.borrowed?.skills.map(s => <div key={s.id} className={unit.skills.some(k => k.id === s.id) ? "" : "lost-kit"}>
        {s.name} · from {unit.borrowed!.name}
        {s.effect.type === "rend" && unit.weapon?.id === "bow" && " · Bow attacks do not cause Bleed"}{!unit.skills.some(k => k.id === s.id) && " · " + unit.borrowed!.name + " is down"}
      </div>)}
      {hasHide(unit) && <div>Hide · ready</div>}
      {unit.ward && <div className="magic-note">Ward · ready</div>}
      {unit.skills.some(s => s.effect.type === "bloodrage") && <div>Bloodrage +{bloodrage(unit)}%</div>}
      {unit.dazzled && <div className="magic-note">Dazzled · adjacent squares only{unit.dazzled === 2 && " · 2 turns"}</div>}
      {unit.blinded && <div>Blinded · cannot aim at units</div>}
      {!!unit.chill && <div className="ice-note">{["", "Chilled · Move halved", "Frostbound · Cannot move", frozenSpin(unit) ? "Frozen · Whirlwind in place only" : "Frozen · Cannot move or act"][unit.chill]}</div>}
      {unit.skills.some(s => s.effect.type === "purify") && <div>Purify · dispels heal, heals dispel</div>}
      {!!tether(unit) && <div>Tether · +{tether(unit) * 100}% per creature</div>}
      {unit.skills.some(s => s.effect.type === "chill_step") && <div>Chill Step · chills enemies you move through</div>}
      {unit.skills.some(s => s.effect.type === "arcane_edge") && !unit.edge && <div>Arcane Edge · not primed</div>}
      {unit.edge?.weapon && <div>Arcane Edge · next weapon hit +{unit.edge.weapon * 100}%</div>}
      {unit.edge?.spell && <div>Arcane Edge · next spell +{unit.edge.spell * 100}%</div>}
      {unit.skills.some(s => s.effect.type === "retaliate") && <div>Retaliate · {state?.units
        .filter(target => unit.marks?.includes(target.id)).map(target => target.name).join(", ") || "No marks"}</div>}
      {unit.skills.some(s => s.effect.type === "hold_fast") && <div>{unit.skills.find(s => s.effect.type === "hold_fast")?.name} · {unit.holdFastUsed ? "Used" : "Ready"}</div>}
      {percent !== undefined && <div>Devotion · {Math.round(percent)}%</div>}
      {unit.judgment !== undefined && <div>Judgment · {unit.judgment} · cap {judgmentCap(unit)}</div>}
      {unit.pinned && <div>Pinned · Cannot move</div>}
      {unit.iced && <div className="ice-note">Iced weapon · Next attack</div>}
      {unit.aegis && <div>Aegis · Def +{unit.aegis} · Res +{unit.aegis}</div>}
      {unit.rune && <div>Rune: {unit.rune === "none" ? "None" : elementNames[unit.rune]} · {runeEffect(unit, unit.rune)}</div>}
      {unit.elementalShield && <div>{shieldNames[unit.elementalShield]} · {shieldRules[unit.elementalShield]}</div>}
      {unit.imbue && <div>Weapon imbued: {elementNames[unit.imbue]} · next attack</div>}
      {unit.sanctuary && <div>Sanctuary · +{unit.sanctuary} Resistance</div>}
      {unit.fortifyBonus && <div>Fortify · +{unit.fortifyBonus} Defense</div>}
      {unit.hexedUntil && <div>Hexed · Resistance halved</div>}
      {unit.challenged && <div>Challenged · Can attack only {state?.units.find(u => u.id === unit.challenged)?.name ?? "Guardian"}</div>}
      {steadyAim(unit) !== undefined && <div>Steady Aim +{steadyAim(unit)! * 100}%</div>}
      {unit.pierced && <div>Pierced {unit.pierced.cut * 100}%</div>}
      {unit.sunderedUntil && <div>Sundered · Defense halved</div>}
      {unit.confronting && <div>Confronting · Enemies stop beside this unit</div>}
      {unit.shield && <div>{unit.shield.holding ? "Holding the line" : "Shield raised"}: halves physical attacks from its front</div>}
      {unit.recovery && <div className="recovering">In Recovery: heals {recoveryAmount(unit.maxHp, unit.recovery)} at the start of its next turn</div>}
      {unit.stealth?.hidden && <>
        <div className="hidden-unit">In stealth until its next turn</div>
        {inspecting && <div>It cannot be targeted. Area attacks still hit it.</div>}
      </>}
      {inspecting && unit.faction === "enemy" && state?.rules.enemy_ai === "scored" &&
        <div role="region" aria-label="Enemy skills" tabIndex={0} className="enemy-skills">
          <EnemySkillCaption />
          {unit.skills.slice().reverse().map(skill => <div key={skill.id}><b>{skill.name}</b> · {skillDescription(skill, unit.weapon, unit.dazzled)}</div>)}
        </div>}
      {unit.weakened && <div>Weakened · −{unit.weakened * 100}% damage</div>}
      {unit.silencePhases && <div>Silenced: no skills {phase === unit.faction ? "this" : "next"} turn</div>}
      {unit.downCount !== undefined && unit.downCount < 3 && <div>Down count {unit.downCount} of 3{unit.downCount === 1 && " · next fall is death"}</div>}
    </div>
  </>;
  if (!unit.gear) return details;
  // Give the armor line the full panel width below the badge.
  return <div style={{ width: "100%", minWidth: 0 }}>
    <div style={{ display: "flex", gap: 7 }}>{details}</div>
    <div style={{ marginTop: 5, fontSize: 12, fontWeight: 400, lineHeight: 1.5 }}><WornGear unit={unit} /></div>
  </div>;
}
