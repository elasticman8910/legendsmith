"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import skirmish from "../../data/battles/test_skirmish.json";
import { placeUnits } from "../../src/engine/core/placeUnits";
import type { DrawUnit } from "../../src/engine/scene/battle";
import { validateBattleConfig } from "../../src/translate/battleConfig";
import { loadRegistries } from "../../src/translate/registries";

const BattleGrid = dynamic(() => import("../../components/BattleGrid"), {
  ssr: false,
});

function prepareBattle(): { units: DrawUnit[]; messages: string[] } {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) return { units: [], messages: result.errors };

  const placement = placeUnits(result.config, 10, 10);
  if (!placement.ok) return { units: [], messages: [placement.error] };

  const { roster } = loadRegistries();
  const names = new Map(roster.units.map(unit => [unit.id, unit.name]));
  const units = result.config.units.map(unit => ({
    id: unit.id,
    name: names.get(unit.roster_ref)!,
    faction: unit.faction,
    ...placement.positions[unit.id],
  }));
  return { units, messages: [`Battle config OK: ${units.length} units`, ...result.warnings] };
}

const battle = prepareBattle();

export default function BattleTest() {
  return (
    <main className="battle">
      <Link href="/">Home</Link>
      <BattleGrid units={battle.units} />
      <div className="status" role="status">
        {battle.messages.map((message, index) => <div key={index}>{message}</div>)}
      </div>
    </main>
  );
}
