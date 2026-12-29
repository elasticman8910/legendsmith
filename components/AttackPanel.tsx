import { BurnRow, HitList, HitRow, type DefeatRule } from "./AreaHits";
import type { BattleUnit } from "../src/engine/core/battleState";
import type { previewAttack } from "../src/engine/core/combat";
import { attackDamageText, attackText, label, lethalText } from "../src/translate/battleWords";
import { Icon } from "./BattleIcon";
import { ShieldNote } from "./Shield";

export function AttackPanel({ selected, focused, preview, downed, rule = downed ? "downed" : "fainted" }: {
  selected: BattleUnit; focused: BattleUnit; preview: NonNullable<ReturnType<typeof previewAttack>>; downed: boolean; rule?: DefeatRule;
}) {
  return <div className={`attack-preview single-preview${preview.friendly ? " warning" : ""}`} aria-live="polite">
    {preview.friendly && <strong><Icon name="warning" />Warning: an ally will be hit! </strong>}
    {preview.hits ? <HitList hits={preview.hits} rule={rule} /> : <>
      <div>
        {attackText(label(selected.name), label(focused.name), label(preview.hit.name), preview.hit !== focused)}
        {`: ${attackDamageText(preview)}`}
        {preview.defeats
          ? preview.hit.creature ? ", vanishes" : rule === "easy" && preview.hit.faction === "ally" ? ", goes down" : ", " + lethalText(selected.name, preview.hit.name, downed, preview.hit.downCount!)
          : null}
        <ShieldNote amount={preview.unshieldedDamage} />
      </div>
      <HitRow preview={preview} rule={rule} />
    </>}
    <BurnRow hits={preview.hits ?? [preview]} user={selected} rule={rule} />
  </div>;
}
