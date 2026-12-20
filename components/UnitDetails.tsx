import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import { label, objectName } from "../src/translate/battleWords";
import { recoveryAmount } from "../src/engine/core/status";
import { Badge } from "./BattleIcon";

type Props = {
  unit: BattleUnit;
  inspecting: boolean;
  phase?: BattleState["phase"];
  actions?: string;
  routeHint?: boolean;
};

export function UnitDetails({ unit, inspecting, phase, actions, routeHint }: Props) {
  const { attack, defense, magic, resistance, speed, move, range } = unit.stats;
  const name = label(unit.name);
  return <>
    <Badge unit={unit} />
    <div className="unit-details">
      <div className="unit-heading">
        <span>{inspecting ? "Inspecting " + objectName(name) : name}</span> · HP {unit.hp}/{unit.maxHp}
      </div>
      <div className="unit-stats">
        Atk <b>{attack}</b> · Def <b>{defense}</b> · Mag <b>{magic}</b> · Res <b>{resistance}</b><br />
        Spd <b>{speed}</b> · Move <b>{move}</b> · Range <b>{range}</b>
      </div>
      {actions && <div className="remaining">{actions}{unit.hasMoved && " · Moved"}</div>}
      <div>Facing {unit.facing}</div>
      {unit.shield && <div>Shield raised: halves physical attacks from its front</div>}
      {unit.recovery && <div className="recovering">In Recovery: heals {recoveryAmount(unit.maxHp, unit.recovery)} at the start of its next turn</div>}
      {unit.stealth?.hidden && <>
        <div className="hidden-unit">In stealth until its next turn</div>
        {inspecting && <div>It cannot be targeted. Area attacks still hit it.</div>}
      </>}
      {unit.silencePhases && <div>Silenced: no skills {phase === unit.faction ? "this" : "next"} turn</div>}
      {unit.downCount < 3 && <div>Down count {unit.downCount} of 3{unit.downCount === 1 && " · next fall is death"}</div>}
      {routeHint && <div className="route-hint">Tap a gold-edged square to arrive from that side.</div>}
    </div>
  </>;
}
