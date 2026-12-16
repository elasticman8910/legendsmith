import type { Skill } from "../src/translate/skillRegistry";
import type { previewArea } from "../src/engine/core/area";
import { castText, label } from "../src/translate/battleWords";

export default function AreaPanel({ skill, preview }: {
  skill: Skill; preview: ReturnType<typeof previewArea>;
}) {
  if (!preview) return <div className="attack-preview">{skill.name}<br />Choose a marked tile.</div>;
  const { user, hits, result } = preview;
  return <div className="attack-preview area-preview" aria-live="polite">
    <b>{castText(user.name, skill.name, hits.length)}</b>
    <div>{hits.map(({ hit, friendly, damage }) => {
      const after = result.units.find(u => u.id === hit.id)!;
      let effect = "";
      if (after.downed || after.saved) effect = " · down";
      if (after.defeated) effect = result.rules.defeat_rule === "fainted" ? " · defeated" : " · dead";
      if (after.fled) effect = " · fled";
      return <span key={hit.id} className={friendly ? "own-hit" : ""}>
        {label(hit.name)} −{damage}{effect}{friendly && " (yours)"}
      </span>;
    })}</div>
  </div>;
}
