import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import { identity, unitClass } from "../src/translate/unitNames";

export function RoleTag({ unit }: { unit: BattleUnit }) {
  const role = identity(unit).displayRole;
  return role ? <small style={{ color: "var(--gold-hi)", fontSize: 11, fontWeight: 500 }}>{role}</small> : null;
}

export function WildDetails({ unit }: { unit: BattleUnit }) {
  if (!unit.wild) return null;
  const kind = unitClass(unit);
  return <small style={{ display: "block", color: "var(--gold-hi)", fontSize: 12 }}>
    {unit.wild.leader && "Leader · "}{unit.name.replace(/ \d+$/, "") !== kind && kind + " · "}
    Lv {unit.level} · {unit.skills.map(s => s.name).join(" · ")}
  </small>;
}

export function EnemyNames({ state }: { state: BattleState }) {
  return <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", fontSize: 13 }}>
    {state.units.filter(u => u.faction === "enemy" && !u.companion).map(u =>
      <span key={u.id}>{u.name} <RoleTag unit={u} /><WildDetails unit={u} /></span>)}
  </div>;
}
