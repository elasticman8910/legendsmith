import { beastArt } from "../src/engine/scene/beastArt";
import { classLabel } from "../src/engine/scene/token";
import type { BattleUnit } from "../src/engine/core/battleState";

const paths = {
  items: "M8 3h8M10 3v6l-6 9q-1 3 2 3h12q3 0 2-3l-6-9V3M8 13h8",
  heal: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z",
  revive: "M12 21V4m-7 7 7-7 7 7M4 18h16",
  skills: "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  back: "M15 4 7 12l8 8",
  attack: "M3 21l6-6m-5-2 7 7M7 14 17 4l5-2-2 6-10 9",
  wait: "M5 3h14M5 21h14M7 3v3c0 3 4 4 5 6-1 2-5 3-5 6v3M17 3v3c0 3-4 4-5 6 1 2 5 3 5 6v3",
  undo: "M9 4 3 10l6 6M4 10h11a5 5 0 0 1 0 10h-3",
  flag: "M5 22V3h14l-4 5 4 5H5",
  confirm: "m3 12 6 6L21 5",
  cancel: "M5 5l14 14M5 19 19 5",
  warning: "M12 2 1 21h22ZM12 9v5m0 3v.2",
  crest: "M12 2 3 5v6q0 7 9 11 9-4 9-11V5ZM8 11l3 3 5-6",
  loss: "M12 2 3 5v6q0 7 9 11 9-4 9-11V5ZM12 2l-2 7 4 3-3 5 1 5",
  restart: "M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none"
      stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}


export function Badge({ unit }: { unit: Pick<BattleUnit, "name" | "faction" | "rosterRef" | "promotedLetters" | "creature" | "companion" | "wild"> }) {
  const beast = unit.creature && !unit.creature.element ? "spider" : unit.wild?.kind ?? unit.companion?.kind;
  const hostile = unit.wild || (unit.creature && unit.faction === "enemy");
  if (beast && beast !== "horse") return <span aria-hidden="true" className={hostile ? "mini creature enemy" : "mini creature beast"}
    style={hostile ? { clipPath: "circle()" } : undefined}>
    <svg viewBox="0 0 100 100" width="24" height="24" style={{ position: "relative" }}>
      {beast === "boar" || beast === "spider" ? <>
        <path fill={hostile ? "#fff2df" : "#ccfff5"} d={beastArt[beast].shape} />
        <path fill="#052c36" fillRule="evenodd" d={beastArt[beast].detail} /></> : beast === "hawk" ? <path fill="#ccfff5" d="M0 16L39 32L50 20L61 32L100 16L84 44H74L82 50L60 59L66 81H34L40 59L18 50L26 44H16Z"/> : <>
      <path fill="#ccfff5" d={beast === "wolf" ? "M8 8L38 27H62L92 8L85 60L50 92L15 60Z"
        : "M20 40A17 17 0 1 1 36 24H64A17 17 0 1 1 80 40A35 33 0 1 1 20 40Z"} />
      <path fill="#052c36" d="M25 40L42 46V53H30Z M75 40L58 46V53H70Z M40 62H60L50 74Z" /></>}
    </svg>
  </span>;
  if (unit.companion) return <span aria-hidden="true" className="mini creature horse">
    <svg viewBox="0 0 32 32" width="24" height="24" style={{ position: "relative" }}>
      <path d="M3 6h7m12 0h7M6 6v10a10 10 0 0 0 20 0V6" stroke="#432408" strokeWidth="5" fill="none" />
    </svg>
  </span>;
  if (unit.creature) return <span aria-hidden="true" className="mini creature">
    <b>{unit.creature.element === "earth" ? "🪨" : unit.creature.element === "lightning" ? "⚡" : unit.creature.element === "fire" ? "🔥" : "❄"}</b>
  </span>;
  const words = unit.name.split(" ");
  const initials = words.length === 1 ? unit.name.slice(0, 2) : words.slice(0, 3).map(word => word[0]).join("");
  return <span aria-hidden="true" className={`mini ${unit.faction}`}><b>{classLabel(unit.rosterRef, unit.name, unit.promotedLetters) ?? initials.toUpperCase()}</b></span>;
}
