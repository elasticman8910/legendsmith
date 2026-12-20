import type { BattleUnit } from "../src/engine/core/battleState";
import type { previewAttack } from "../src/engine/core/combat";
import { attackDamageText, attackText, label, lethalText } from "../src/translate/battleWords";
import { Icon } from "./BattleIcon";
import { ShieldNote } from "./Shield";

export function AttackPanel({ selected, focused, preview, downed }: {
  selected: BattleUnit; focused: BattleUnit; preview: NonNullable<ReturnType<typeof previewAttack>>; downed: boolean;
}) {
  return <div className={preview.friendly ? "attack-preview warning" : "attack-preview"} aria-live="polite">
    {preview.friendly && <strong><Icon name="warning" />Warning: an ally will be hit! </strong>}
    <div>
      {attackText(label(selected.name), label(focused.name), label(preview.hit.name), preview.hit !== focused)}
      {`: ${attackDamageText(preview)}`}
      {preview.secondDamage && preview.defeats ? " (0 HP left)" : null}
      {preview.defeats
        ? ", " + lethalText(selected.name, preview.hit.name, downed, preview.hit.downCount)
        : ` (${preview.hit.hp} to ${preview.targetHpAfter} HP)`}
      <ShieldNote amount={preview.unshieldedDamage} />
    </div>
    {!preview.friendly && (
      <div className="damage-bar" aria-hidden="true">
        <span style={{ width: preview.targetHpAfter / preview.hit.maxHp * 100 + "%" }} />
        <span style={{ width: (preview.hit.hp - preview.targetHpAfter) / preview.hit.maxHp * 100 + "%" }} />
      </div>
    )}
  </div>;
}
