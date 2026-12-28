import { extraPlay } from "./routeActions";
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { previewSummon } from "../src/engine/core/summon";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { moveUnit } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";
import { enemyFor, defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const party = defaultTicks(base);

type Square = [number, number];
// Act in order. A square target is Sweep or Flame Cross. The optional last square is the move before acting.
type Action = [unit: string, target: string | Square, move?: Square];
type Route = { seed: number; hybrid?: "knight" | "sentinel" | "paladin" | "runeknight" | "battlemage" | "trickster" | "sage" | "summoner"; idle?: number; enemies?: string[]; monk?: boolean; level: number; formation: Square[]; turns: Action[][] };

const routes: Route[] = [
  { level: 1, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], seed: 104, turns: [
    [["scout", "hide"]],
    [["scout", "enemy_monk", [6, 3]], ["mage", [5, 2], [5, 6]]],
    [["fighter", [4, 5], [4, 6]], ["mage", "enemy_scout"], ["guard", "enemy_scout", [4, 5]], ["scout", "enemy_scout", [5, 4]]],
    [["guard", "revive scout", [5, 3]], ["mage", [5, 1], [4, 4]], ["fighter", "enemy_monk", [6, 5]]],
    [["mage", "enemy_monk", [5, 6]], ["scout", "enemy_mage", [7, 1]], ["fighter", [6, 0], [6, 1]], ["guard", "enemy_guard", [5, 0]]],
    [["fighter", "enemy_fighter", [8, 2]], ["mage", [6, 7], [7, 5]], ["scout", "enemy_fighter"]],
    [["guard", "revive scout", [7, 0]], ["fighter", "enemy_monk", [6, 4]]],
    [["scout", "enemy_fighter"], ["fighter", "enemy_fighter", [8, 2]], ["guard", "enemy_guard"]],
    [["fighter", "enemy_guard", [9, 0]], ["guard", "enemy_guard"]],
    [["guard", "enemy_guard"], ["scout", "enemy_guard", [8, 1]]],
    [["fighter", [9, 5], [9, 4]], ["scout", "enemy_monk", [9, 5]]],
    [["fighter", "enemy_monk", [6, 3]], ["scout", "enemy_monk", [6, 5]]],
  ] },
  { level: 5, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], seed: 22, turns: [
    [["scout", "hide"]],
    [["mage", [4, 3], [5, 6]], ["fighter", [3, 4], [3, 5]], ["scout", "enemy_mage", [5, 4]]],
    [["scout", "enemy_mage", [3, 1]], ["mage", "enemy_monk", [6, 4]], ["fighter", [5, 3], [5, 4]]],
    [["fighter", "revive scout", [3, 2]], ["mage", [7, 3], [6, 6]]],
    [["mage", "enemy_guard", [4, 5]], ["fighter", "enemy_scout", [2, 0]]],
    [["guard", "revive mage", [4, 6]], ["fighter", [4, 3], [3, 3]]],
    [["mage", [6, 6], [5, 3]], ["fighter", [7, 2], [6, 2]]],
    [["fighter", "enemy_fighter", [8, 1]], ["guard", "enemy_monk", [5, 8]]],
    [["fighter", "enemy_fighter"], ["guard", "enemy_monk"], ["mage", [7, 0], [5, 2]]],
    [["guard", "enemy_monk"]],
    [["guard", "enemy_monk"], ["mage", [4, 7], [4, 3]]],
    [["guard", "enemy_monk"]],
    [["mage", [4, 9], [4, 5]], ["guard", "enemy_monk"]],
    [["guard", "enemy_monk", [6, 9]]],
  ] },
  { level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 122, turns: [
    [["scout", "hide"], ["guard", "+protect", [4, 8]]],
    [["mage", "+storm enemy_mage", [5, 7]], ["scout", "enemy_fighter", [2, 5]]],
    [["scout", "enemy_scout", [3, 7]], ["guard", "revive mage", [5, 6]], ["fighter", "cut enemy_scout", [4, 8]]],
    [["guard", "+protect", [4, 7]], ["mage", [6, 2], [6, 6]], ["scout", "+hide"]],
    [["scout", "enemy_mage", [4, 3]], ["guard", "+walk", [5, 6]], ["mage", "+storm enemy_fighter", [7, 5]]],
    [["guard", "enemy_scout", [5, 4]], ["fighter", "cut enemy_scout", [4, 5]], ["mage", [4, 2], [5, 5]]],
    [["mage", "enemy_monk", [4, 6]], ["fighter", "revive scout", [3, 3]], ["guard", "enemy_monk", [3, 4]]],
    [["scout", "enemy_monk", [4, 4]], ["fighter", "cut enemy_monk", [3, 5]], ["guard", "enemy_monk", [5, 5]]],
    [["fighter", "enemy_monk"], ["guard", "+protect", [3, 4]], ["scout", "enemy_guard", [3, 0]]],
    [["guard", "+walk", [4, 2]], ["scout", "+hide"]],
    [["scout", "enemy_guard", [4, 1]], ["guard", "+bash enemy_guard", [3, 0]]],
    [["guard", "enemy_guard"], ["scout", "+hide"]],
    [["scout", "enemy_guard"]],
  ] },
  { level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 104, turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [["scout", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_mage", [5, 4]], ["mage", [5, 2], [5, 6]]],
    [["fighter", "enemy_monk"], ["mage", "enemy_monk", [6, 6]], ["scout", "enemy_monk", [6, 3]]],
    [["mage", [6, 2], [6, 5]], ["fighter", "revive scout", [5, 3]]],
    [["scout", "enemy_monk", [8, 3]], ["mage", "enemy_monk", [7, 4]], ["fighter", "cut enemy_guard", [2, 3]]],
    [["mage", [9, 3]], ["guard", "enemy_fighter", [1, 9]], ["fighter", "enemy_guard", [0, 4]]],
    [["fighter", "cut enemy_guard", [0, 1]], ["mage", "enemy_scout", [5, 5]]],
    [["mage", [3, 9], [4, 6]], ["fighter", "enemy_guard", [1, 1]]],
  ] },
  { level: 30, formation: [[4, 8], [5, 9], [6, 8], [5, 8]], seed: 22, turns: [
    [["scout", "hide"], ["mage", [5, 1], [5, 5]], ["guard", "fortify"], ["fighter", "+walk", [4, 4]]],
    [["mage", "+storm enemy_mage", [6, 3]], ["fighter", "+spin 6 1", [5, 2]], ["guard", "+challenge", [5, 6]], ["scout", "+blink 5 4 5 3", [5, 5]]],
    [["scout", "enemy_fighter", [7, 0]], ["guard", "+protect", [3, 6]], ["mage", [5, 0], [4, 2]], ["fighter", "cut enemy_guard", [4, 0]]],
    [["guard", "enemy_scout", [4, 4]], ["scout", "enemy_scout", [5, 3]]],
    [["scout", "+hide"], ["guard", "revive mage", [3, 2]]],
    [["scout", "+blink 5 2 6 2", [5, 1]], ["guard", "+challenge", [5, 1]]],
    [["guard", "enemy_scout", [5, 3]], ["scout", "enemy_scout", [6, 4]]],
    [["scout", "enemy_monk", [3, 3]], ["guard", "enemy_monk", [4, 2]]],
    [["guard", "+challenge", [5, 4]], ["scout", "+blink 3 4 3 5", [2, 4]]],
    [["scout", "enemy_monk", [1, 5]], ["guard", "enemy_monk", [3, 5]]],
    [["guard", "+protect", [1, 6]], ["scout", "enemy_guard"]],
    [["guard", "+challenge", [0, 4]], ["scout", "+blink 0 2 0 1", [0, 3]]],
    [["scout", "enemy_guard"]],
  ] },
  { level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 102, turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [5, 3], [5, 7]], ["scout", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_mage", [5, 4]]],
    [["fighter", "enemy_monk", [6, 3]], ["guard", "revive scout", [2, 5]], ["mage", "enemy_monk", [6, 6]]],
    [["mage", [6, 2], [6, 5]], ["scout", "revive fighter", [6, 4]]],
    [["guard", "enemy_guard", [2, 2]], ["scout", "enemy_monk", [3, 2]]],
    [["scout", "enemy_monk", [3, 0]], ["mage", [4, 1], [4, 4]], ["guard", "enemy_monk", [3, 2]]],
    [["guard", "enemy_scout", [2, 1]]],
    [["guard", "enemy_monk", [1, 0]], ["mage", [3, 0], [4, 2]]],
    [["mage", "enemy_guard", [5, 2]]],
    [["mage", [0, 1], [4, 1]], ["guard", "enemy_fighter"]],
  ] },
  { monk: true, level: 10, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 103, turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["unit_monk", "+walk", [6, 7]], ["guard", "+walk", [4, 9]]],
    [["fighter", "cut enemy_scout"], ["guard", "enemy_scout", [5, 8]], ["scout", "enemy_scout", [7, 8]], ["unit_monk", "slam enemy_scout"]],
    [["scout", "enemy_mage", [7, 4]], ["unit_monk", "+recover"], ["guard", "+protect", [7, 7]], ["fighter", "enemy_mage", [6, 5]]],
    [["scout", "enemy_mage", [4, 6]], ["guard", "enemy_fighter", [5, 8]], ["unit_monk", "enemy_fighter"], ["fighter", "cut enemy_monk"]],
    [["unit_monk", "+recover"], ["scout", "enemy_fighter", [1, 8]], ["fighter", "enemy_monk", [6, 2]], ["guard", "+protect", [7, 7]]],
    [["scout", "enemy_fighter", [4, 7]], ["guard", "+walk", [6, 5]], ["fighter", "cut enemy_monk", [7, 1]]],
    [["guard", "+protect", [4, 6]], ["fighter", "enemy_monk"], ["scout", "enemy_guard", [2, 5]]],
    [["fighter", "cut enemy_monk", [8, 0]], ["guard", "+walk", [1, 6]], ["scout", "+hide", [1, 5]]],
    [["guard", "+protect"], ["scout", "enemy_guard", [0, 4]]],
    [["scout", "enemy_guard", [0, 7]], ["guard", "enemy_guard"]],
    [["scout", "enemy_guard", [0, 4]], ["guard", "+protect", [0, 5]]],
    [["guard", "enemy_guard", [1, 5]], ["scout", "+hide", [4, 5]]],
    [["guard", "+protect", [3, 5]], ["scout", "enemy_monk", [6, 5]]],
    [["guard", "enemy_monk", [5, 4]], ["scout", "enemy_monk"]],
  ] },
  { monk: true, level: 20, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 22, turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["fighter", "+spin 5 4", [5, 6]], ["guard", "+challenge", [3, 6]], ["scout", "+blink 5 3 4 3", [5, 5]], ["unit_monk", "+walk", [6, 7]]],
    [["unit_monk", "slam enemy_mage", [7, 5]], ["guard", "+protect"], ["fighter", "cut enemy_monk"], ["scout", "enemy_fighter"]],
    [["fighter", "enemy_monk", [5, 2]], ["guard", "+walk", [3, 5]], ["scout", "enemy_fighter", [3, 1]], ["unit_monk", "+walk", [7, 3]]],
    [["unit_monk", "slam enemy_monk", [6, 1]], ["fighter", "+spin 2 0", [4, 0]], ["guard", "revive scout", [3, 2]]],
    [["guard", "+challenge", [0, 2]], ["scout", "enemy_scout", [1, 0]], ["unit_monk", "enemy_monk", [6, 0]]],
    [["unit_monk", "slam enemy_monk", [7, 0]], ["scout", "+blink 7 1 6 1", [6, 0]], ["guard", "+protect", [1, 1]]],
    [["unit_monk", "enemy_monk", [6, 2]], ["scout", "enemy_monk", [7, 1]], ["guard", "+walk", [1, 4]]],
    [["guard", "+challenge", [2, 4]], ["unit_monk", "slam enemy_monk", [6, 3]], ["scout", "enemy_monk", [7, 4]]],
    [["unit_monk", "enemy_guard", [6, 5]], ["guard", "enemy_scout", [1, 5]], ["scout", "+blink 1 4 2 4", [3, 4]]],
    [["guard", "+protect", [3, 4]], ["scout", "enemy_guard", [5, 6]], ["unit_monk", "slam enemy_guard"]],
    [["guard", "+walk", [6, 4]], ["scout", "enemy_guard", [8, 7]], ["unit_monk", "enemy_guard", [7, 6]]],
    [["unit_monk", "slam enemy_guard", [9, 7]], ["guard", "+challenge", [8, 5]]],
    [["guard", "+protect", [9, 6]], ["unit_monk", "enemy_guard", [8, 5]]],
    [["guard", "+bash enemy_guard"], ["unit_monk", "slam enemy_guard", [9, 4]]],
  ] },
  { monk: true, level: 30, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 22, turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["unit_monk", "+walk", [4, 9]], ["fighter", "+spin 5 4", [5, 6]], ["scout", "+blink 5 3 4 3", [5, 5]], ["guard", "+challenge", [3, 6]]],
    [["guard", "+protect", [1, 7]], ["fighter", "cut enemy_fighter"], ["scout", "enemy_fighter", [4, 5]], ["unit_monk", "slam enemy_scout"]],
    [["scout", "enemy_scout", [3, 8]], ["unit_monk", "enemy_scout"], ["guard", "enemy_scout", [2, 9]], ["fighter", "enemy_monk"]],
    [["unit_monk", "+walk", [4, 7]], ["guard", "+protect", [4, 8]], ["scout", "+blink 3 4 3 3", [4, 4]]],
    [["guard", "+challenge", [4, 5]], ["scout", "enemy_monk", [4, 2]], ["unit_monk", "+walk", [5, 5]]],
    [["guard", "enemy_monk", [3, 4]], ["scout", "enemy_monk", [2, 5]], ["unit_monk", "slam enemy_monk", [4, 5]]],
    [["scout", "+blink 2 7 2 6", [1, 8]], ["unit_monk", "enemy_monk", [3, 7]], ["guard", "+protect", [3, 6]]],
    [["scout", "enemy_monk", [2, 9]], ["guard", "+challenge", [3, 9]], ["unit_monk", "slam enemy_monk", [1, 8]]],
    [["scout", "+hide", [0, 8]], ["guard", "+protect", [2, 8]]],
    [["scout", "+blink 2 9 3 9", [1, 9]], ["unit_monk", "slam enemy_guard", [1, 9]], ["guard", "+bash enemy_guard"]],
    [["unit_monk", "enemy_guard"], ["guard", "+challenge"], ["scout", "enemy_guard"]],
    [["scout", "enemy_guard"], ["unit_monk", "slam enemy_guard"], ["guard", "enemy_guard"]],
    [["scout", "+blink 2 9 3 9", [4, 9]], ["unit_monk", "enemy_guard"], ["guard", "enemy_guard"]],
    [["guard", "enemy_guard"]],
  ] },
  { monk: true, level: 40, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 22, turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["unit_monk", "+walk", [4, 9]], ["fighter", "+spin 5 4", [5, 6]], ["scout", "+blink 5 3 4 3", [5, 5]], ["guard", "+challenge", [3, 6]]],
    [["guard", "+protect", [1, 7]], ["fighter", "cut enemy_fighter"], ["scout", "enemy_fighter", [4, 5]], ["unit_monk", "slam enemy_scout"]],
    [["unit_monk", "enemy_scout", [3, 8]], ["fighter", "enemy_monk"], ["guard", "enemy_scout", [2, 9]], ["scout", "enemy_scout", [4, 9]]],
    [["unit_monk", "+walk", [5, 7]], ["scout", "+blink 4 3 4 2", [4, 4]], ["guard", "+protect"]],
    [["guard", "+walk", [2, 6]], ["scout", "enemy_monk", [4, 4]], ["unit_monk", "+walk", [4, 5]]],
    [["unit_monk", "slam enemy_monk", [5, 3]], ["guard", "+challenge", [4, 5]], ["scout", "enemy_monk", [3, 3]]],
    [["guard", "enemy_monk", [5, 4]], ["unit_monk", "enemy_monk", [3, 4]], ["scout", "+blink 4 4 4 5"]],
    [["guard", "enemy_monk"], ["unit_monk", "slam enemy_monk"], ["scout", "enemy_monk", [4, 3]]],
    [["unit_monk", "enemy_guard"], ["scout", "enemy_guard", [3, 2]], ["guard", "+challenge", [4, 3]]],
    [["scout", "+blink 2 4 2 5", [1, 4]], ["unit_monk", "slam enemy_guard"], ["guard", "+protect", [3, 5]]],
    [["scout", "enemy_guard", [1, 4]], ["unit_monk", "enemy_guard", [2, 3]], ["guard", "enemy_guard", [3, 4]]],
    [["guard", "+challenge", [1, 5]], ["unit_monk", "slam enemy_guard", [3, 4]], ["scout", "enemy_guard", [3, 6]]],
    [["scout", "+blink 2 5 3 5", [4, 5]]],
  ] },
  { idle: 11, enemies: ["unit_fighter", "unit_guard", "unit_acolyte"],
    level: 10, formation: [[2, 8], [6, 8], [3, 8], [4, 8]], seed: 22, turns: [
    [["guard", "fortify"], ["mage", [4, 1], [4, 5]], ["scout", "hide"]],
    [["mage", "enemy_unit_acolyte", [5, 4]]],
    [["mage", [3, 1], [3, 5]]],
    [["mage", "enemy_fighter", [3, 2]]],
    [["mage", [1, 0], [2, 3]]],
    [["mage", "enemy_fighter", [3, 3]]],
    [["fighter", "cut enemy_guard", [2, 4]]],
    [["scout", "enemy_fighter", [1, 5]], ["fighter", "revive mage", [3, 2]]],
    [["fighter", "cut enemy_unit_acolyte", [1, 4]], ["mage", [0, 5], [3, 5]], ["scout", "enemy_fighter", [0, 7]]],
    [["fighter", "enemy_guard", [1, 6]], ["mage", "enemy_guard", [3, 7]]],
    [["mage", [3, 7], [3, 4]]],
  ] },
  { idle: 5, enemies: ["unit_guard_hp", "unit_scout_attack", "unit_class_mage", "unit_monk_defense"],
    level: 10, formation: [[6, 9], [5, 8], [4, 8], [2, 8]], seed: 22, turns: [
    [["guard", "+protect", [3, 8]], ["scout", "hide"], ["mage", "+walk", [3, 6]]],
    [["scout", "enemy_unit_guard_hp", [3, 4]], ["mage", "+storm enemy_mage", [3, 5]]],
    [["scout", "enemy_mage"], ["guard", "revive mage", [3, 6]]],
    [["scout", "+hide"], ["mage", [6, 1], [6, 5]], ["guard", "+protect", [6, 6]]],
    [["mage", "+storm enemy_unit_monk_defense", [7, 4]], ["fighter", "cut enemy_unit_scout_attack", [6, 5]], ["scout", "enemy_unit_guard_hp", [4, 0]], ["guard", "enemy_unit_scout_attack", [5, 4]]],
    [["scout", "enemy_unit_monk_defense", [4, 2]], ["guard", "enemy_unit_monk_defense", [5, 1]], ["fighter", "revive mage", [6, 4]]],
    [["fighter", "cut enemy_unit_scout_attack", [3, 3]], ["mage", [4, 2], [6, 2]], ["guard", "enemy_unit_monk_defense"]],
    [["fighter", "enemy_unit_monk_defense", [5, 3]], ["guard", "+bash enemy_unit_monk_defense"]],
  ] },
  { idle: 4, enemies: ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage", "unit_acolyte"],
    level: 10, formation: [[7, 9], [6, 9], [6, 8], [4, 9]], seed: 121, turns: [
    [["scout", "hide"], ["guard", "+protect", [6, 7]], ["mage", "+walk", [4, 6]]],
    [["scout", "enemy_mage", [6, 3]], ["mage", [7, 2], [7, 6]], ["guard", "enemy_scout", [4, 6]]],
    [["mage", "enemy_fighter", [6, 4]], ["scout", "enemy_unit_acolyte", [6, 0]], ["guard", "+protect", [1, 6]]],
    [["scout", "+hide"], ["mage", [3, 0], [3, 4]], ["fighter", "cut enemy_fighter", [7, 5]]],
    [["guard", "revive mage", [3, 5]], ["fighter", "enemy_fighter", [4, 5]], ["scout", "enemy_unit_acolyte", [3, 2]]],
    [["fighter", "cut enemy_fighter", [5, 2]], ["mage", [4, 1], [4, 5]], ["guard", "+protect"]],
    [["fighter", "revive scout", [3, 1]], ["guard", "+walk", [5, 4]], ["mage", "enemy_guard", [5, 3]]],
    [["fighter", "cut enemy_guard", [6, 1]], ["mage", [7, 2], [6, 5]], ["scout", "enemy_guard", [7, 2]], ["guard", "+protect", [6, 2]]],
    [["guard", "+walk", [3, 2]], ["mage", "+walk", [5, 3]], ["scout", "+hide", [3, 1]]],
    [["mage", [5, 0], [4, 3]], ["guard", "+protect", [2, 1]], ["fighter", "cut enemy_scout"], ["scout", "enemy_scout", [7, 0]]],
  ] },
  { hybrid: "knight", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 102, turns: [
    [["guard", "+protect"], ["scout", "hide"]],
    [["mage", "+storm enemy_fighter", [2, 8]], ["fighter", "+walk", [6, 6]], ["guard", "+walk", [4, 8]], ["scout", "enemy_fighter", [2, 5]]],
    [["fighter", "strike enemy_scout", [3, 7]], ["mage", [2, 3], [1, 6]], ["guard", "enemy_scout"], ["scout", "enemy_scout", [2, 8]]],
    [["fighter", "revive mage", [2, 6]], ["guard", "enemy_scout", [2, 7]], ["scout", "enemy_scout", [0, 7]]],
    [["guard", "+protect", [0, 6]], ["scout", "+hide", [0, 3]], ["mage", "+storm enemy_mage", [3, 6]], ["fighter", "strike enemy_mage", [4, 4]]],
    [["fighter", "enemy_mage", [3, 3]], ["scout", "enemy_mage", [2, 4]], ["guard", "+walk", [2, 5]]],
    [["guard", "enemy_monk", [4, 4]], ["scout", "enemy_monk", [3, 5]], ["fighter", "strike enemy_monk"]],
    [["fighter", "enemy_monk", [2, 4]], ["scout", "enemy_monk", [3, 3]], ["guard", "enemy_monk"]],
    [["guard", "enemy_monk"], ["fighter", "strike enemy_monk"], ["scout", "+hide", [7, 3]]],
    [["fighter", "+walk", [5, 4]], ["guard", "+protect", [7, 4]], ["scout", "enemy_guard", [9, 4]]],
    [["fighter", [8, 2], [8, 3]], ["guard", "revive scout", [8, 4]]],
    [["guard", "+protect"], ["scout", "+hide"], ["fighter", "strike enemy_guard"]],
    [["fighter", "enemy_guard"], ["scout", "enemy_guard"]],
  ] },
  { hybrid: "knight", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 22, turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [["mage", [6, 3], [6, 7]], ["scout", "enemy_fighter", [2, 4]], ["fighter", "strike enemy_mage", [5, 4]]],
    [["mage", "enemy_monk", [7, 5]], ["guard", "revive scout", [2, 5]], ["fighter", "shieldbreaker enemy_monk", [7, 6]]],
    [["guard", "enemy_scout"], ["mage", [7, 4], [6, 7]], ["fighter", "strike enemy_monk", [7, 5]]],
    [["guard", "enemy_guard", [1, 5]], ["mage", "enemy_monk", [8, 6]], ["fighter", "enemy_monk", [7, 6]]],
    [["mage", [9, 5], [6, 6]], ["guard", "enemy_scout"], ["fighter", [3, 5], [3, 6]]],
    [["fighter", "revive guard", [2, 5]]],
    [["fighter", "shieldbreaker enemy_scout", [2, 4]], ["mage", [1, 5], [4, 6]]],
    [["fighter", "strike enemy_fighter", [2, 1]]],
    [["mage", [1, 2], [2, 5]], ["fighter", [1, 1], [0, 1]]],
    [["fighter", "shieldbreaker enemy_guard", [0, 0]]],
    [["fighter", "strike enemy_guard", [1, 1]], ["mage", [0, 0], [0, 4]]],
    [["mage", "enemy_guard", [0, 2]]],
  ] },
  { hybrid: "knight", level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 102, turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [5, 3], [5, 7]], ["scout", "enemy_fighter", [2, 4]], ["fighter", "strike enemy_mage", [5, 4]]],
    [["fighter", "shieldbreaker enemy_monk", [6, 5]], ["mage", "enemy_monk", [5, 5]], ["guard", "revive scout", [2, 5]]],
    [["mage", [2, 2], [5, 2]], ["fighter", "enemy_monk", [7, 5]], ["guard", "enemy_guard", [2, 3]], ["scout", "enemy_fighter", [0, 2]]],
    [["guard", "enemy_guard", [2, 4]], ["mage", "enemy_scout", [7, 1]], ["fighter", [5, 2], [6, 2]]],
    [["mage", [2, 0], [5, 0]], ["fighter", [5, 6], [5, 5]], ["guard", "enemy_monk", [3, 6]]],
    [["guard", "enemy_monk", [4, 6]], ["fighter", "enemy_monk"]],
    [["fighter", "strike enemy_monk", [3, 5]], ["guard", "enemy_monk"], ["mage", [4, 4], [3, 1]]],
    [["guard", "enemy_guard", [2, 6]], ["mage", "enemy_guard", [2, 3]]],
    [["mage", [2, 3], [1, 2]]],
  ] },
  { hybrid: "sentinel", level: 10, formation: [[7, 9], [6, 9], [6, 8], [4, 9]], seed: 22, turns: [
    [["mage", "+walk", [4, 6]], ["guard", "confront"], ["scout", "hide"]],
    [["guard", "+walk", [6, 7]], ["scout", "enemy_mage", [6, 3]], ["mage", [5, 2], [6, 5]], ["fighter", "+walk", [7, 5]]],
    [["mage", "+storm enemy_guard", [6, 4]], ["guard", "+walk", [3, 7]], ["fighter", "cut enemy_monk", [7, 1]], ["scout", "enemy_monk", [5, 1]]],
    [["fighter", "enemy_fighter", [6, 0]], ["scout", "enemy_fighter"], ["mage", [4, 0], [4, 4]], ["guard", "+walk", [1, 6]]],
    [["guard", "enemy_scout", [2, 7]], ["scout", "enemy_monk", [3, 1]], ["mage", "enemy_monk", [3, 2]], ["fighter", "cut enemy_monk", [4, 0]]],
    [["fighter", "enemy_monk", [4, 2]], ["mage", [1, 6], [3, 4]], ["guard", "enemy_scout", [1, 6]]],
    [["mage", "enemy_scout", [3, 5]], ["fighter", "revive scout", [3, 0]]],
    [["mage", "+walk", [4, 3]], ["scout", "enemy_guard", [7, 1]], ["fighter", "+walk", [6, 0]]],
    [["scout", "enemy_guard", [8, 0]], ["mage", [7, 1], [5, 1]], ["fighter", "cut enemy_guard", [7, 1]]],
    [["mage", "enemy_guard", [4, 1]]],
  ] },
  { hybrid: "sentinel", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 104, turns: [
    [["guard", "confront"], ["scout", "hide"]],
    [["scout", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_mage", [5, 4]], ["mage", [5, 2], [5, 6]]],
    [["fighter", "enemy_monk"], ["mage", "enemy_monk", [6, 6]], ["scout", "enemy_monk", [6, 3]]],
    [["mage", [6, 2], [6, 5]], ["fighter", "revive scout", [5, 3]]],
    [["scout", "enemy_monk", [8, 3]], ["mage", "enemy_monk", [7, 4]], ["fighter", "cut enemy_guard", [2, 3]]],
    [["mage", [9, 3]], ["guard", "pin enemy_fighter", [1, 9]], ["fighter", "enemy_guard", [0, 4]]],
    [["fighter", "cut enemy_fighter", [0, 8]], ["mage", "enemy_scout", [8, 4]]],
    [["fighter", "enemy_guard", [0, 4]]],
    [["fighter", "cut enemy_guard", [1, 3]]],
  ] },
  { hybrid: "sentinel", level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 22, turns: [
    [["scout", "hide"], ["guard", "confront"]],
    [["scout", "+blink 2 3 2 2", [2, 4]], ["guard", "+walk", [1, 6]], ["fighter", "+spin 5 4", [5, 4]], ["mage", [4, 3], [4, 7]]],
    [["mage", "+storm enemy_fighter", [3, 7]], ["scout", "enemy_fighter", [3, 4]]],
    [["guard", "pin enemy_scout", [4, 6]], ["mage", [2, 3], [1, 6]], ["scout", "enemy_guard", [2, 4]]],
    [["guard", "enemy_monk", [4, 4]], ["scout", "+blink 4 3 4 2", [5, 3]]],
    [["guard", "enemy_monk"], ["scout", "enemy_monk"]],
    [["guard", "revive scout", [3, 2]]],
    [["scout", "+blink 4 1 3 1", [5, 1]]],
    [["guard", "pin enemy_scout", [2, 3]], ["scout", "enemy_scout", [1, 2]]],
    [["scout", "+hide"]],
    [["scout", "+blink 2 2 3 2", [1, 1]]],
  ] },
  { hybrid: "paladin", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 106, turns: [
    [["scout", "hide"], ["guard", "aegis guard"]],
    [["mage", [3, 3], [3, 7]]],
    [["mage", "+storm enemy_guard", [5, 7]], ["scout", "+hide", [7, 6]], ["guard", "+walk", [4, 7]], ["fighter", "cut enemy_guard", [5, 4]]],
    [["mage", [6, 3], [6, 6]], ["scout", "enemy_fighter", [7, 4]], ["guard", "revive fighter", [5, 5]]],
    [["scout", "enemy_monk", [4, 3]], ["fighter", "cut enemy_monk"], ["mage", "enemy_mage", [5, 8]], ["guard", "enemy_monk", [3, 4]]],
    [["mage", [3, 4], [3, 7]], ["guard", "+walk", [4, 6]], ["scout", "enemy_mage", [4, 8]]],
    [["mage", "enemy_mage", [4, 9]]],
  ] },
  { hybrid: "runeknight", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 22, turns: [
    [["scout", "hide"], ["guard", "elemental_shield guard"]],
    [["mage", "+storm enemy_fighter", [2, 7]], ["guard", "+walk", [4, 7]]],
    [["fighter", "+walk", [4, 6]], ["mage", [1, 4]], ["scout", "+hide", [6, 5]], ["guard", "+walk", [5, 6]]],
    [["fighter", "cut enemy_guard", [4, 2]], ["scout", "enemy_monk", [6, 1]], ["guard", "+walk", [2, 6]]],
    [["scout", "enemy_mage", [6, 4]], ["mage", [5, 3], [5, 7]], ["guard", "enemy_scout", [1, 8]], ["fighter", "enemy_monk", [6, 3]]],
    [["fighter", "cut enemy_guard", [5, 3]], ["mage", "+walk", [5, 6]], ["scout", "enemy_guard", [4, 2]], ["guard", "+walk", [0, 6]]],
    [["fighter", "+walk", [3, 2]], ["scout", "enemy_monk", [3, 0]], ["mage", [1, 5], [4, 4]], ["guard", "+bash enemy_fighter", [1, 5]]],
    [["mage", "+walk", [2, 4]], ["fighter", "cut enemy_monk", [2, 0]], ["guard", "+walk", [1, 2]], ["scout", "enemy_monk", [0, 0]]],
    [["fighter", "enemy_monk", [1, 1]]],
  ] },
  { hybrid: "battlemage", level: 10, formation: [[5, 9], [3, 8], [2, 8], [2, 9]], seed: 22, turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [["guard", "+walk", [4, 8]], ["scout", "enemy_fighter", [2, 3]], ["mage", "+storm enemy_fighter", [2, 6]], ["fighter", "spell enemy_mage", [5, 7]]],
    [["guard", "enemy_scout", [4, 5]], ["mage", [5, 4], [4, 6]], ["scout", "enemy_monk", [3, 4]]],
    [["scout", "enemy_monk", [2, 0]], ["mage", "+walk", [4, 4]], ["guard", "revive fighter", [5, 3]]],
    [["guard", "+protect"], ["mage", "+storm enemy_guard", [4, 3]], ["fighter", "+walk", [5, 0]]],
    [["guard", "enemy_monk", [3, 3]], ["fighter", "revive scout", [1, 0]]],
    [["fighter", "+walk", [4, 1]], ["scout", "enemy_monk", [3, 4]], ["mage", [5, 4], [6, 3]], ["guard", "enemy_monk", [4, 3]]],
    [["fighter", "+walk", [3, 3]], ["guard", "enemy_monk", [2, 4]], ["scout", "enemy_monk", [2, 6]], ["mage", "+walk", [6, 5]]],
    [["fighter", "+walk", [3, 7]], ["mage", [2, 8], [6, 8]], ["scout", "enemy_guard", [0, 8]], ["guard", "+protect", [3, 6]]],
    [["scout", "+hide"], ["guard", "+walk", [0, 6]], ["mage", "+walk", [5, 9]], ["fighter", "enemy_guard", [1, 9]]],
    [["scout", "enemy_guard"]],
  ] },
  { hybrid: "trickster", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 113, turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["scout", "ice enemy_mage", [5, 4]], ["mage", "+storm enemy_fighter", [2, 7]]],
    [["scout", "enemy_monk"], ["guard", "revive mage", [2, 8]], ["fighter", "cut enemy_scout", [3, 6]]],
    [["scout", "+hide"], ["guard", "enemy_scout"], ["fighter", "revive mage", [2, 6]]],
    [["scout", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_fighter"], ["mage", "+storm enemy_guard", [4, 6]], ["guard", "+protect", [4, 7]]],
    [["guard", "+walk", [1, 7]], ["fighter", "enemy_fighter", [2, 5]], ["mage", [1, 4], [5, 4]]],
    [["mage", "+walk", [5, 3]], ["fighter", "cut enemy_monk", [2, 2]], ["guard", "+protect"]],
    [["guard", "+walk", [1, 4]], ["mage", "+storm enemy_monk", [5, 0]], ["fighter", "enemy_monk", [2, 0]]],
    [["guard", "+protect", [0, 5]], ["fighter", "cut enemy_monk", [2, 1]], ["mage", [3, 1], [7, 1]]],
    [["mage", "enemy_monk", [5, 2]]],
    [["guard", "+protect"], ["mage", [6, 2], [3, 3]]],
  ] },
  { hybrid: "sage", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 104, turns: [
    [["scout", "hide"], ["guard", "+protect"]],
    [["mage", "dispel enemy_scout", [4, 8]], ["scout", "enemy_fighter", [3, 4]]],
    [["guard", "+protect", [3, 8]], ["mage", [5, 4], [4, 6]], ["scout", "enemy_fighter"]],
    [["guard", "revive scout", [3, 5]], ["mage", "enemy_mage", [5, 4]], ["fighter", "+walk", [5, 8]]],
    [["guard", "+protect"], ["fighter", "+walk", [6, 5]], ["mage", [3, 3]]],
    [["mage", "enemy_scout", [5, 5]], ["guard", "enemy_scout", [5, 4]], ["fighter", "cut enemy_scout", [5, 2]]],
    [["fighter", "enemy_monk", [4, 4]], ["guard", "+protect"], ["mage", [0, 3], [3, 4]]],
    [["fighter", "revive mage"], ["guard", "enemy_monk", [5, 5]]],
    [["mage", [3, 6], [3, 2]], ["fighter", "cut enemy_guard", [4, 5]], ["guard", "enemy_guard", [3, 6]]],
    [["guard", "enemy_monk", [4, 7]], ["mage", "enemy_monk", [3, 5]]],
    [["mage", [4, 9], [5, 6]], ["guard", "+protect", [4, 6]]],
    [["guard", "enemy_monk", [4, 7]], ["mage", "enemy_monk"]],
    [["mage", [3, 8], [3, 5]], ["guard", "enemy_guard", [3, 9]]],
    [["guard", "enemy_guard", [1, 9]], ["mage", "+walk", [2, 6]]],
    [["mage", [0, 8], [0, 6]]],
  ] },
  { hybrid: "summoner", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 22, turns: [
    [["mage", "summon 4 5", [4, 6]]],
    [["mage", [4, 1], [3, 4]], ["fire", "enemy_mage", [5, 3]]],
    [["guard", "+protect", [4, 8]], ["scout", "+hide", [1, 5]]],
    [["scout", "enemy_mage", [5, 5]], ["guard", "enemy_fighter", [5, 6]]],
    [["scout", "enemy_fighter", [1, 6]], ["guard", "enemy_scout"]],
    [["scout", "enemy_fighter", [4, 5]], ["fighter", "+walk", [5, 7]], ["guard", "enemy_monk"]],
    [["scout", "enemy_monk", [6, 5]], ["fighter", "revive guard"]],
    [["fighter", "enemy_scout", [4, 4]], ["guard", "enemy_scout", [5, 5]]],
    [["guard", "revive scout", [6, 4]], ["fighter", "cut enemy_monk"]],
    [["fighter", "enemy_monk", [3, 2]], ["scout", "enemy_guard", [4, 3]], ["guard", "enemy_guard", [5, 4]]],
    [["fighter", "cut enemy_monk"], ["scout", "enemy_monk", [2, 1]], ["guard", "+protect", [4, 2]]],
    [["scout", "enemy_monk", [3, 0]], ["guard", "enemy_guard", [7, 2]], ["fighter", "enemy_guard", [6, 1]]],
    [["guard", "+bash enemy_guard", [8, 3]], ["scout", "enemy_guard", [7, 1]], ["fighter", "cut enemy_guard", [8, 0]]],
  ] },
  { hybrid: "summoner", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 22, turns: [
    [["mage", "summon ice 4 5", [4, 6]]],
    [["mage", [4, 1], [5, 4]], ["ice", "spike 4 2", [4, 3]]],
    [["guard", "+protect", [4, 8]], ["scout", "+hide"]],
    [["scout", "enemy_fighter", [3, 3]]],
    [["scout", "enemy_mage", [4, 7]], ["guard", "+protect", [3, 7]], ["fighter", "+walk", [4, 8]]],
    [["guard", "+walk", [3, 6]], ["scout", "enemy_guard", [4, 3]]],
    [["fighter", "cut enemy_guard", [3, 5]], ["guard", "revive scout", [4, 4]]],
    [["fighter", "enemy_monk"], ["guard", "enemy_monk", [2, 4]], ["scout", "enemy_monk", [1, 5]]],
    [["guard", "enemy_monk"], ["fighter", "cut enemy_monk", [2, 6]], ["scout", "enemy_monk", [3, 5]]],
    [["guard", "+protect", [2, 7]], ["fighter", "revive scout", [4, 5]]],
    [["scout", "+hide"], ["guard", "enemy_guard", [1, 9]], ["fighter", "+walk", [4, 6]]],
    [["guard", "enemy_guard", [0, 9]], ["fighter", "cut enemy_scout"], ["scout", "enemy_scout", [5, 5]]],
    [["scout", "+hide", [3, 8]], ["fighter", "+walk", [2, 7]], ["guard", "+protect", [2, 8]]],
    [["fighter", "cut enemy_guard", [1, 7]], ["guard", "enemy_guard"], ["scout", "enemy_guard", [0, 8]]],
  ] },
  { hybrid: "knight", level: 20, formation: [[4, 8], [5, 9], [6, 8], [5, 8]], seed: 22, turns: [
    [["scout", "hide"], ["mage", [5, 1], [5, 5]], ["guard", "fortify"], ["fighter", "+walk", [4, 4]]],
    [["mage", "+storm enemy_monk", [4, 3]], ["fighter", "shieldbreaker enemy_mage", [4, 1]], ["scout", "+blink 5 4 5 3", [6, 4]], ["guard", "+challenge", [5, 6]]],
    [["guard", "revive mage", [4, 4]], ["scout", "enemy_monk", [3, 0]], ["fighter", "strike enemy_monk", [2, 1]]],
    [["scout", "enemy_mage", [2, 2]], ["guard", "+bash enemy_guard"], ["fighter", "revive mage", [4, 2]]],
    [["scout", "+blink 5 3 6 3", [4, 3]], ["guard", "+challenge", [4, 3]], ["fighter", [5, 2]]],
    [["guard", "enemy_fighter"], ["fighter", "strike enemy_scout", [5, 4]], ["scout", "enemy_scout", [4, 5]]],
    [["scout", "enemy_monk", [4, 0]], ["fighter", "shieldbreaker enemy_guard", [5, 7]], ["guard", "enemy_monk", [3, 1]]],
    [["fighter", "strike enemy_guard", [4, 9]], ["scout", "+blink 2 0 3 0"], ["guard", "+challenge"]],
    [["scout", "enemy_monk", [3, 3]], ["fighter", "enemy_guard", [6, 8]], ["guard", "+protect", [3, 4]]],
    [["scout", "+walk", [5, 6]], ["fighter", "strike enemy_guard", [5, 7]], ["guard", "+walk", [5, 5]]],
    [["scout", "+blink 5 8 5 9", [4, 8]], ["fighter", "shieldbreaker enemy_guard", [4, 8]]],
  ] },
  { hybrid: "sentinel", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 104, turns: [
    [["guard", "confront"], ["scout", "hide"]],
    [["scout", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_mage", [5, 4]], ["mage", [5, 2], [5, 6]]],
    [["fighter", "enemy_monk"], ["mage", "enemy_monk", [6, 6]], ["scout", "enemy_monk", [6, 3]]],
    [["mage", [6, 2], [6, 5]], ["fighter", "revive scout", [5, 3]]],
    [["scout", "enemy_monk", [8, 3]], ["mage", "enemy_monk", [7, 4]], ["fighter", "cut enemy_guard", [2, 3]]],
    [["mage", [9, 3]], ["guard", "pin enemy_fighter", [1, 9]], ["fighter", "enemy_guard", [0, 4]]],
    [["fighter", "cut enemy_fighter", [0, 8]], ["mage", "enemy_scout", [8, 4]]],
    [["fighter", "enemy_guard", [0, 4]]],
    [["fighter", "cut enemy_guard", [1, 3]]],
  ] },
];

function nextTurn(state: BattleState) {
  state = endPhase(state);
  for (let i = 0; i <= state.units.length * 2; i++) {
    const next = nextEnemyAction(state);
    if (state.outcome) return state;
    if (next === state) return endPhase(state);
    state = next;
  }
  throw Error("Enemy phase did not finish");
}

function act(state: BattleState, [id, target, move]: Action) {
  if (id === "fire" || id === "ice") id = state.units.find(u => u.creature?.element === id)!.id;
  state = selectUnit(state, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    const moved = moveUnit(state, ...move);
    expect(moved).not.toBe(state);
    state = moved;
  }
  let next: BattleState;
  if (typeof target === "string" && target.startsWith("+")) next = extraPlay(state, id, target);
  else if (typeof target !== "string") {
    next = castArea(state, id, id === "fighter" ? "sweep" : "flame_cross", { column: target[0], row: target[1] });
  } else if (target.startsWith("judgment_strike ") || target.startsWith("mend ")) {
    const [skill, victim] = target.split(" ");
    const caster = state.units.find(u => u.id === id)!;
    const patient = state.units.find(u => u.id === victim)!;
    next = useSkill(state, skill, victim);
    if (skill === "mend") {
      expect(next.units.find(u => u.id === victim)!.hp).toBeGreaterThan(patient.hp);
    } else {
      expect(caster.judgment).toBeGreaterThan(0);
      expect(next.units.find(u => u.id === victim)!.hp).toBeLessThan(patient.hp);
    }
  } else if (target.startsWith("spike ")) {
    const [, column, row] = target.split(" ").map(Number);
    next = castArea(state, id, "ice_spike", { column, row });
    expect(next.log.slice(state.log.length)).toContainEqual(expect.objectContaining({ type: "cast", skill: "Ice Spike" }));
  } else if (target.startsWith("summon ")) {
    const [column, row] = target.split(" ").slice(-2).map(Number);
    next = previewSummon(state, target.includes("ice") ? "ice" : "fire", { column, row })!.result;
    expect(next.log.at(-1)).toMatchObject({ type: "summon", hp: 44 });
  } else if (target === "wait") {
    next = waitUnit(state);
  } else if (target.startsWith("dispel ")) {
    next = useSkill(state, "dispel", target.slice(7));
    expect(next.log.at(-1)).toMatchObject({ type: "dispel", removed: ["Stealth"] });
  } else if (target.startsWith("ice ")) {
    const cast = useSkill(state, "ice_illusion", id);
    expect(cast.units.find(u => u.id === id)?.iced).toBe(true);
    next = attackUnit(cast, target.slice(4));
    expect(next).not.toBe(cast);
  } else if (target.startsWith("spell ")) {
    next = castArea(state, id, "spellstrike", state.units.find(u => u.id === target.slice(6))!);
  } else if (target === "confront") {
    next = raiseShield(state, "up", id, "confront");
  } else if (target.startsWith("shieldbreaker ") || target.startsWith("pin ")) {
    const [skill, victim] = target.split(" ");
    next = useSkill(state, skill, victim);
    expect(next.log.slice(state.log.length)).toContainEqual(expect.objectContaining({
      type: "attack", skill: skill === "pin" ? "Pin" : "Shieldbreaker", targetId: victim,
    }));
  } else if (target.startsWith("strike ")) {
    next = useSkill(state, "guarded_strike", target.slice(7));
  } else if (target.startsWith("aegis ") || target.startsWith("elemental_shield ")) {
    const [skill, ally] = target.split(" ");
    const cast = useSkill(state, skill, ally);
    expect(cast).not.toBe(state);
    next = raiseShield(cast, "up");
    expect(next).not.toBe(cast);
  } else if (target === "raise") {
    next = raiseShield(state, "up");
  } else if (target === "fortify" || target === "hold") {
    const ready = target === "fortify" ? useSkill(state, "fortify", id) : state;
    if (target === "fortify") expect(ready).not.toBe(state);
    next = raiseShield(ready, "up", id, true);
    expect(next).not.toBe(ready);
  } else if (target === "hide") {
    next = useSkill(state, "stealth", id);
    expect(next.log.at(-1)).toMatchObject({ type: "stealth", unitId: id });
  } else if (target.startsWith("cut ") || target.startsWith("slam ")) {
    const [skill, enemy] = target.split(" ");
    next = useSkill(state, skill === "cut" ? "sunder" : "body_slam", enemy);
  } else if (target === "salts + devotion") {
    next = useItem(state, "smelling_salts", "mage");
    expect(next.log.slice(state.log.length)).toMatchObject([
      {type:"item", targetId:"mage", hpAfter:57},
      {type:"devotion", targetId:"mage", healed:9},
    ]);
    expect(next.units.find(u => u.id === "mage")!.hp).toBe(66);
  } else if (target.startsWith("revive ")) {
    const ally = target.slice(7);
    const fallen = state.units.find(u => u.id === ally)!;
    expect(fallen.downed).toBe(true);
    next = useItem(state, "smelling_salts", ally);
    expect(next.units.find(u => u.id === ally)!.hp).toBe(Math.round(fallen.maxHp / 2));
  } else {
    next = attackUnit(state, target);
  }
  expect(next).not.toBe(state);
  return waitUnit(next);
}

const promoted = ["unit_fighter", "unit_monk", "unit_guard", "unit_scout", "unit_class_mage"];

test.each(routes)("winning route %# at $level $hybrid (Monk instead of Mage: $monk) $enemies", ({ seed, level, formation, turns, monk, enemies, hybrid }) => {
  const team = monk ? [...party.slice(0, 3), "unit_monk"] : party;
  const enemy = enemyFor(base, level);
  if (enemies) enemy.chosen = enemies;
  // Keep the original item allocations for each lineup.
  const carriers = monk && level === 10 ? ["unit_monk", "unit_monk"]
    : (monk && level === 30) || level === 1 ? ["unit_guard", "unit_guard"]
    : !monk && level === 40 ? ["unit_guard", "unit_scout"] : ["unit_fighter", "unit_guard"];
  const slots = Object.fromEntries(team.map(id => [id, [null, null]])) as import("../src/engine/core/carriedItems").Loadout;
  for (const id of carriers) slots[id][slots[id].indexOf(null)] = "smelling_salts";
  const focus: import("../src/engine/core/focus").PartyFocus = hybrid === "knight" ? { unit_fighter: ["attack", "defense"] as const }
    : hybrid === "summoner" ? { unit_class_mage: ["magic", "hp"] as const }
    : hybrid === "sage" ? { unit_class_mage: ["magic", "resistance"] as const }
    : hybrid === "trickster" ? { unit_scout: ["speed", "magic"] as const }
    : hybrid === "battlemage" ? { unit_fighter: ["attack", "magic"] as const }
    : hybrid === "paladin" ? { unit_guard: ["defense", "resistance"] as const }
    : hybrid === "runeknight" ? { unit_guard: ["defense", "magic"] as const }
    : hybrid === "sentinel" ? { unit_guard: ["defense", "hp"] as const } : {};
  const choices = promoted.map(id => Object.hasOwn(focus, id) ? id + ":" + hybrid : id);
  const initial = fieldLineup(base, 4, team, level, focus, choices, {}, enemy, hybrid ? undefined : slots);
  const fighterHybrid = hybrid === "knight" || hybrid === "battlemage";
  if (hybrid) {
    const member = initial.units.find(u => u.faction === "ally" && Object.hasOwn(focus, u.rosterRef))!;
    expect(member.name).toBe(hybrid[0].toUpperCase() + hybrid.slice(1));
  }
  for (const unit of initial.units.filter(u => u.rosterRef === "unit_fighter")) {
    expect(unit.weapon?.id).toBe(level >= 10 && !(fighterHybrid && unit.faction === "ally") ? "axe" : "sword");
  }
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) {
      placing = formationTap(formationTap(placing, unit), { column, row });
    }
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  expect(state).toMatchObject({ phase: "ally", rules: { second_hit: true, defeat_rule: "downed" } });
  for (const [i, actions] of turns.entries()) {
    if (i) state = nextTurn(state);
    expect(state.outcome).toBeNull();
    for (const action of actions) state = act(state, action);
  }
  expect(state).toMatchObject({ turn: turns.length, outcome: "victory" });
  if (level === 1) expect(state.units.flatMap(u => u.slots ?? []).filter(Boolean)).toEqual([]);
});

const paladins: { seed: number; origin: string; formation: Square[]; turns: Action[][] }[] = [
  { origin: "unit_guard", formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 102, turns: [
    [["guard", "aegis guard"], ["scout", "+hide", [2, 4]]],
    [["fighter", "+spin 5 4", [5, 4]], ["mage", [5, 2], [5, 6]], ["guard", "+walk", [3, 6]], ["scout", "+blink 5 2 5 1", [4, 2]]],
    [["fighter", "cut enemy_scout", [4, 7]], ["mage", "enemy_scout", [6, 6]], ["guard", "enemy_scout", [5, 6]], ["scout", "enemy_fighter"]],
    [["mage", [4, 2], [4, 6]], ["fighter", "+walk", [4, 5]], ["guard", "+walk", [7, 5]]],
    [["guard", "judgment_strike enemy_guard", [7, 2]], ["mage", "enemy_monk"], ["fighter", "revive scout", [4, 1]]],
    [["scout", "+blink 3 6 3 7", [4, 5]], ["mage", [8, 3], [7, 6]], ["guard", "+bash enemy_fighter"], ["fighter", "+spin 9 1", [8, 1]]],
    [["fighter", "+walk", [9, 4]], ["scout", "enemy_monk", [1, 7]], ["guard", "salts + devotion", [7, 5]]],
    [["mage", [2, 6], [6, 6]], ["scout", "+hide", [6, 7]], ["guard", "enemy_guard", [8, 7]], ["fighter", "cut enemy_guard", [9, 8]]],
  ] },
  { origin: "unit_acolyte", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], seed: 102, turns: [
    [["unit_acolyte", "+aegis"], ["mage", [5, 1], [5, 5]]],
    [["unit_acolyte", "mend mage", [6, 5]]],
    [["unit_acolyte", "judgment_strike enemy_scout", [7, 5]], ["mage", [7, 1], [5, 3]]],
    [["unit_acolyte", "enemy_scout", [5, 6]], ["scout", "enemy_scout", [5, 5]], ["fighter", "enemy_scout", [4, 4]]],
    [["fighter", "revive mage", [6, 3]], ["scout", "enemy_monk", [4, 2]]],
    [["mage", [8, 0], [7, 3]], ["scout", "enemy_monk", [2, 2]], ["fighter", "cut enemy_monk", [3, 3]]],
    [["scout", "enemy_monk", [2, 0]], ["fighter", "enemy_monk", [3, 1]]],
    [["scout", "enemy_guard", [7, 0]]],
    [["unit_acolyte", "enemy_fighter", [7, 5]], ["scout", "enemy_guard", [8, 4]]],
    [["scout", "enemy_fighter", [8, 9]]],
    [["scout", "enemy_fighter"], ["fighter", "cut enemy_guard", [4, 0]]],
    [["fighter", "enemy_guard", [7, 0]]],
    [["fighter", "cut enemy_guard", [9, 2]]],
  ] },
];
test.each(paladins)("level 20 Judgment Strike victory with $origin", ({ seed, origin,formation,turns}) => {
  const team = ["unit_fighter",origin,"unit_scout","unit_class_mage"];
  const initial = fieldLineup(base,4,team,20,{[origin]:["defense","resistance"]},
    [team[0],origin+":paladin",team[2],team[3]],{},enemyFor(base,20));
  let placing = openFormation(initial);
  formation.forEach(([column,row],i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing,unit),{column,row});
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  for (const [i,actions] of turns.entries()) {
    if (i) state = nextTurn(state);
    for (const action of actions) state = act(state, action);
  }
  const strike = state.log.findIndex(e => e.type === "attack" && e.skill === "Judgment Strike");
  expect(strike).toBeGreaterThan(-1);
  if (origin === "unit_acolyte") {
    expect(state.log.slice(0,strike).some(e => e.type === "heal" && e.skill === "Mend")).toBe(true);
  }
  expect(state).toMatchObject({outcome:"victory",turn:turns.length});
});

test.each([[1,7],[5,7],[10,6],[20,6],[30,5],[40,5]])("idle loss at level %i", (level, turn) => {
  let state = fieldLineup({ ...base, enemySeed: 22 }, 4, party, level, {}, promoted, {}, enemyFor(base, level));
  for (let i = 0; i < 20 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn });
  const hashes: Record<number, string> = {
    1: "b6e52217b9998f342c681e5116fc3eb10b9cb4eaad7525de24c05219668949f1",
    5: "3b9e74c28bd4fa42f62a24575a01aff9e89bb70a5e38ef117b3b79aff252ee55",
    10: "e05e6ac17f960e061aec524847d4c86debb30df5f03dfb64423263921e36c0f7",
    20: "aff5190f3b2129ee2130f5625e55f07bf2bc287b727379eb8881a8b6244d7655",
    30: "f5d950db369fc2ab4364ad72773fbaae0f500c7b4e25a9522891559446309dde",
    40: "76ded88672c11506c4eef160bd43716804f6cf864ebb92df20bc5e7dada1414f",
  };
  expect(createHash("sha256").update(JSON.stringify(state.log)).digest("hex")).toBe(hashes[level]);
});

test.each(routes.filter(r => r.enemies))("priority idle against $enemies", ({ enemies, idle }) => {
  const enemy = { ...enemyFor(base, 10), chosen: enemies! };
  let state = fieldLineup({ ...base, rules: { ...base.rules, enemy_ai: "priority" } }, 4, party, 10, {}, promoted, {}, enemy);
  for (let i = 0; i < 30 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn: idle });
});
