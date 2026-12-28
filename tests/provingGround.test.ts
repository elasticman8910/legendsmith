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
    [["guard", "+walk", [4, 5]], ["scout", "+hide", [5, 6]], ["mage", "+walk", [5, 7]], ["fighter", "+walk", [2, 6]]],
    [["scout", "enemy_mage", [5, 2]], ["fighter", [2, 1], [2, 2]], ["mage", [4, 1], [5, 4]]],
    [["guard", "enemy_mage", [6, 4]], ["mage", "enemy_mage"], ["scout", "enemy_monk"], ["fighter", [6, 1], [5, 1]]],
    [["scout", "enemy_fighter", [8, 1]], ["mage", [9, 2], [8, 4]], ["guard", "revive fighter", [5, 2]]],
    [["mage", "enemy_guard", [8, 2]], ["fighter", "enemy_monk"], ["guard", "revive scout", [7, 1]]],
    [["guard", "enemy_scout", [6, 0]], ["mage", [5, 1]], ["scout", "enemy_guard", [9, 1]]],
    [["guard", "enemy_monk", [5, 0]], ["mage", "enemy_guard", [8, 3]], ["scout", "enemy_guard"]],
    [["guard", "enemy_scout"], ["scout", "enemy_scout", [6, 1]], ["mage", [3, 1], [5, 3]]],
    [["mage", "enemy_monk", [6, 2]], ["scout", "enemy_monk"]],
  ] },
  { level: 5, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], seed: 22, turns: [
    [["guard", "+walk", [4, 5]], ["scout", "+hide", [4, 6]], ["mage", "+walk", [5, 6]], ["fighter", "+walk", [3, 5]]],
    [["mage", [5, 1], [5, 4]], ["fighter", [4, 1], [4, 2]], ["guard", "+walk", [4, 4]], ["scout", "enemy_mage", [5, 2]]],
    [["fighter", [3, 3], [4, 3]], ["guard", "enemy_monk", [4, 2]], ["mage", "enemy_fighter", [3, 5]], ["scout", "enemy_fighter", [3, 4]]],
    [["mage", [2, 1], [2, 5]], ["guard", "enemy_fighter", [2, 1]], ["scout", "enemy_monk", [5, 1]]],
    [["guard", "revive fighter", [3, 3]], ["mage", "enemy_scout", [1, 5]], ["scout", "enemy_monk", [7, 0]]],
    [["fighter", "revive guard", [3, 2]], ["scout", "enemy_monk", [9, 1]], ["mage", [1, 3], [2, 5]]],
    [["guard", "+walk", [5, 2]], ["fighter", [8, 2], [7, 2]]],
    [["guard", "enemy_monk", [6, 1]], ["fighter", "enemy_monk", [7, 0]], ["mage", "+walk", [5, 5]]],
    [["guard", "enemy_monk", [6, 0]], ["mage", [8, 1], [5, 2]]],
    [["guard", "enemy_guard"], ["mage", "enemy_guard", [4, 1]]],
    [["mage", [5, 2], [4, 0]]],
  ] },
  { level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 122, turns: [
    [["scout", "+hide", [2, 5]], ["guard", "+protect", [4, 7]]],
    [["mage", [4, 2], [4, 6]], ["scout", "enemy_mage", [5, 3]]],
    [["scout", "enemy_fighter", [3, 3]], ["mage", "+storm enemy_guard", [5, 8]], ["guard", "+protect", [5, 9]]],
    [["guard", "enemy_scout", [6, 9]], ["mage", [4, 4], [4, 8]], ["fighter", "cut enemy_guard", [6, 7]]],
    [["guard", "revive mage", [5, 8]], ["fighter", "enemy_fighter", [5, 7]]],
    [["mage", "+attack enemy_guard 4 5"], ["guard", "enemy_monk", [7, 7]], ["fighter", "enemy_guard", [3, 9]]],
    [["mage", [8, 8], [7, 5]], ["guard", "enemy_monk", [9, 8]]],
    [["guard", "enemy_monk"], ["mage", "+walk", [9, 5]]],
    [["mage", [8, 9], [8, 5]], ["guard", "enemy_monk"]],
    [["guard", "enemy_monk", [8, 9]], ["mage", "enemy_monk", [8, 8]]],
  ] },
  { level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 104, turns: [
    [["scout", "hide"], ["fighter", "+walk", [5, 4]], ["mage", "+walk", [5, 6]], ["guard", "+protect", [3, 6]]],
    [["mage", [3, 1], [3, 5]], ["fighter", "+spin 4 0", [4, 2]], ["guard", "+challenge", [3, 3]], ["scout", "+walk", [1, 5]]],
    [["scout", "+blink 0 5 0 6", [0, 4]], ["mage", "enemy_fighter", [1, 5]], ["guard", "enemy_scout", [4, 4]], ["fighter", "cut enemy_scout", [3, 3]]],
    [["scout", "enemy_fighter", [1, 3]], ["fighter", "enemy_monk", [5, 2]], ["guard", "enemy_monk", [5, 4]], ["mage", [4, 3], [3, 5]]],
    [["mage", "+storm enemy_guard", [4, 3]], ["scout", "enemy_guard", [4, 1]], ["guard", "revive fighter", [5, 3]]],
    [["guard", "+challenge", [5, 1]], ["scout", "+blink 6 0 7 0", [5, 0]], ["mage", [4, 0], [4, 4]], ["fighter", "revive scout", [7, 1]]],
    [["scout", "enemy_monk", [5, 3]], ["mage", "enemy_monk", [4, 1]]],
  ] },
  { level: 30, formation: [[4, 8], [5, 9], [6, 8], [5, 8]], seed: 22, turns: [
    [["guard", "+protect", [4, 7]], ["scout", "+hide", [5, 6]]],
    [["mage", "+storm enemy_mage", [4, 6]], ["scout", "+blink 5 3 5 2", [5, 4]], ["fighter", "+spin 2 5", [2, 7]], ["guard", "+challenge", [4, 4]]],
    [["scout", "enemy_fighter", [4, 2]], ["mage", [4, 5], [2, 7]], ["fighter", "revive guard", [5, 4]]],
    [["fighter", "cut enemy_monk"], ["mage", "enemy_guard"], ["scout", "enemy_monk", [7, 4]], ["guard", "enemy_monk", [6, 5]]],
    [["scout", "+blink 6 4 6 3"], ["guard", "+challenge", [7, 4]], ["fighter", "+spin 6 5", [5, 5]]],
    [["guard", "+protect", [6, 6]], ["scout", "+hide", [4, 6]]],
    [["guard", "+bash enemy_guard", [3, 6]], ["scout", "enemy_scout", [5, 9]], ["fighter", "cut enemy_guard", [2, 5]]],
    [["fighter", "+spin 2 8", [2, 6]], ["guard", "+protect", [3, 8]]],
    [["guard", "revive scout", [4, 9]]],
    [["guard", "enemy_scout", [3, 9]]],
  ] },
  { level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 102, turns: [
    [["guard", "+protect", [4, 7]], ["scout", "+hide", [4, 6]], ["mage", "+walk", [5, 6]], ["fighter", "+walk", [4, 5]]],
    [["mage", [6, 2], [6, 6]], ["fighter", "+spin 6 2", [6, 4]], ["guard", "+walk", [3, 5]], ["scout", "+blink 7 2 7 3", [6, 3]]],
    [["mage", "enemy_fighter", [3, 6]], ["scout", "enemy_monk", [9, 4]], ["guard", "+challenge", [5, 4]], ["fighter", "cut enemy_monk", [9, 2]]],
    [["guard", "enemy_scout", [4, 5]], ["mage", "+storm enemy_guard", [6, 6]], ["fighter", "enemy_monk", [7, 3]], ["scout", "enemy_monk", [6, 4]]],
    [["guard", "revive mage", [6, 5]], ["scout", "+blink 5 6 4 6", [5, 5]]],
    [["guard", "+challenge"], ["mage", [5, 4], [5, 8]], ["scout", "revive fighter", [7, 4]]],
    [["mage", "+storm enemy_scout", [2, 8]], ["guard", "enemy_guard", [6, 2]], ["fighter", "cut enemy_guard", [5, 1]], ["scout", "enemy_guard", [7, 1]]],
    [["scout", "+blink 7 0 8 0", [7, 2]], ["fighter", "+spin 7 1", [7, 2]], ["guard", "+protect", [8, 1]]],
    [["scout", "+hide"], ["guard", "+walk", [6, 2]]],
    [["guard", "+challenge", [3, 2]]],
    [["scout", "+hide", [4, 1]], ["fighter", "+spin 2 1", [3, 1]], ["guard", "enemy_scout"]],
    [["guard", "+protect", [3, 1]], ["scout", "+blink 0 0 1 0", [0, 2]]],
  ] },
  { monk: true, level: 10, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 103, turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [],
    [["fighter", "cut enemy_monk", [6, 7]], ["scout", "enemy_monk", [7, 6]], ["guard", "enemy_scout"], ["unit_monk", "slam enemy_scout", [5, 9]]],
    [["fighter", "enemy_mage", [4, 7]], ["scout", "enemy_monk", [3, 5]], ["unit_monk", "revive guard", [3, 8]]],
    [["fighter", "cut enemy_guard"], ["scout", "+hide"], ["unit_monk", "slam enemy_scout"], ["guard", "enemy_mage"]],
    [["fighter", "enemy_mage", [1, 8]], ["guard", "enemy_monk", [4, 7]], ["scout", "enemy_scout", [2, 2]], ["unit_monk", "enemy_monk", [3, 6]]],
    [["scout", "enemy_guard", [4, 2]], ["fighter", "cut enemy_fighter"], ["unit_monk", "revive guard", [4, 6]]],
    [["guard", "enemy_monk", [5, 7]], ["unit_monk", "enemy_monk", [5, 5]]],
    [["guard", "enemy_monk", [4, 6]], ["unit_monk", "enemy_monk"]],
    [["guard", "enemy_fighter"], ["unit_monk", "+recover"]],
    [["unit_monk", "enemy_guard", [4, 4]], ["guard", "enemy_guard", [5, 5]]],
    [["unit_monk", "enemy_fighter", [5, 5]]],
    [["unit_monk", "enemy_guard", [6, 4]]],
  ] },
  { monk: true, level: 20, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 22, turns: [
    [["guard", "+protect", [4, 7]], ["scout", "+hide", [4, 6]], ["fighter", "+walk", [6, 5]]],
    [["fighter", "+spin 5 1", [5, 2]], ["guard", "+challenge", [4, 4]], ["scout", "+blink 4 1 3 1", [4, 3]]],
    [["fighter", "cut enemy_fighter", [5, 3]], ["scout", "enemy_fighter", [5, 1]], ["unit_monk", "+walk", [7, 6]], ["guard", "+bash enemy_fighter", [4, 2]]],
    [["unit_monk", "slam enemy_scout", [5, 5]], ["scout", "enemy_monk", [4, 0]], ["guard", "revive fighter", [6, 3]]],
    [["unit_monk", "enemy_guard", [5, 2]], ["guard", "+challenge", [6, 1]], ["fighter", "+spin 0 3", [2, 3]], ["scout", "+blink 5 0 6 0"]],
    [["unit_monk", "slam enemy_monk"], ["scout", "enemy_monk", [4, 1]], ["guard", "+protect", [5, 3]]],
    [["scout", "enemy_scout", [5, 5]], ["guard", "enemy_monk", [4, 1]], ["unit_monk", "enemy_guard", [4, 2]]],
    [["guard", "+challenge", [2, 1]], ["unit_monk", "slam enemy_guard", [1, 2]], ["scout", "+walk", [1, 4]]],
    [["guard", "enemy_monk", [1, 0]], ["unit_monk", "enemy_guard", [0, 1]], ["scout", "+blink 2 0 2 1", [2, 2]]],
    [["guard", "enemy_monk"], ["scout", "enemy_monk", [3, 0]], ["unit_monk", "slam enemy_monk", [2, 1]]],
    [["unit_monk", "enemy_monk", [3, 2]], ["guard", "+challenge", [2, 1]]],
    [["guard", "enemy_monk", [0, 0]], ["unit_monk", "slam enemy_guard", [2, 1]]],
    [["unit_monk", "enemy_guard"], ["guard", "+protect", [1, 1]]],
    [["unit_monk", "slam enemy_guard", [1, 0]], ["guard", "+challenge"]],
    [["unit_monk", "enemy_guard", [3, 1]], ["guard", "enemy_guard", [2, 0]]],
    [["unit_monk", "enemy_guard", [2, 2]]],
  ] },
  { monk: true, level: 30, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 22, turns: [
    [["guard", "+protect", [4, 7]], ["scout", "+hide", [4, 6]], ["fighter", "+walk", [6, 5]]],
    [["fighter", "+spin 5 1", [5, 2]], ["guard", "+challenge", [4, 4]], ["scout", "+blink 4 1 3 1", [4, 3]]],
    [["scout", "enemy_fighter", [5, 3]], ["fighter", "enemy_fighter", [4, 2]], ["unit_monk", "+walk", [5, 8]], ["guard", "enemy_scout", [5, 5]]],
    [["scout", "enemy_monk", [7, 3]], ["unit_monk", "slam enemy_scout", [6, 9]], ["fighter", "cut enemy_monk", [6, 2]], ["guard", "enemy_monk", [5, 3]]],
    [["scout", "enemy_monk", [7, 1]], ["guard", "revive fighter", [5, 2]], ["unit_monk", "+recover"]],
    [["fighter", "cut enemy_monk", [4, 3]], ["unit_monk", "slam enemy_scout"], ["guard", "enemy_monk"], ["scout", "+blink 6 3 6 4", [7, 3]]],
    [["fighter", "+spin 3 8", [4, 7]], ["unit_monk", "+recover"], ["guard", "+challenge", [7, 3]], ["scout", "enemy_guard", [9, 2]]],
    [["guard", "+protect", [8, 2]], ["scout", "enemy_guard", [8, 6]], ["unit_monk", "+walk", [6, 6]]],
    [["scout", "+blink 9 6 9 7", [8, 5]], ["guard", "+walk", [8, 5]], ["unit_monk", "slam enemy_guard", [8, 6]]],
    [["scout", "enemy_guard", [9, 6]], ["guard", "+challenge", [9, 7]], ["unit_monk", "enemy_guard", [8, 5]], ["fighter", "+walk", [7, 8]]],
    [["scout", "+hide"], ["guard", "+protect", [8, 6]], ["fighter", "+spin 9 4", [7, 4]]],
  ] },
  { monk: true, level: 40, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], seed: 22, turns: [
    [["guard", "+protect", [4, 7]], ["scout", "+hide", [4, 6]], ["fighter", "+walk", [6, 5]]],
    [["fighter", "+spin 5 1", [5, 2]], ["guard", "+challenge", [4, 4]], ["scout", "+blink 4 1 3 1", [4, 3]]],
    [["scout", "enemy_fighter", [5, 3]], ["fighter", "enemy_fighter", [4, 2]], ["unit_monk", "+walk", [5, 8]], ["guard", "enemy_scout", [5, 5]]],
    [["scout", "enemy_monk", [7, 3]], ["unit_monk", "slam enemy_scout", [6, 9]], ["fighter", "cut enemy_monk", [6, 2]], ["guard", "enemy_monk", [5, 3]]],
    [["scout", "+blink 7 2 7 1"], ["guard", "revive fighter", [6, 1]], ["unit_monk", "enemy_scout", [7, 8]]],
    [["scout", "enemy_monk", [7, 2]], ["fighter", "+spin 7 4", [5, 4]], ["unit_monk", "enemy_scout", [8, 7]], ["guard", "+challenge"]],
    [["fighter", "cut enemy_guard", [6, 3]], ["unit_monk", "+recover"], ["scout", "enemy_guard"], ["guard", "enemy_guard", [5, 2]]],
    [["unit_monk", "enemy_scout"], ["scout", "+blink 6 2 6 1"], ["guard", "enemy_guard"]],
    [["scout", "enemy_guard"]],
  ] },
  { idle: 11, enemies: ["unit_fighter", "unit_guard", "unit_acolyte"],
    level: 10, formation: [[2, 8], [6, 8], [3, 8], [4, 8]], seed: 22, turns: [
    [["guard", "+protect", [4, 7]], ["mage", [4, 1], [4, 5]], ["scout", "hide"]],
    [["guard", "+bash enemy_guard", [4, 4]], ["scout", "enemy_guard", [3, 3]], ["mage", "+storm enemy_fighter", [3, 4]]],
    [["scout", "enemy_fighter", [2, 2]], ["mage", [4, 2], [1, 3]], ["guard", "enemy_fighter", [3, 3]]],
    [["guard", "revive scout", [2, 1]]],
    [["mage", [3, 0], [3, 4]], ["scout", "enemy_guard", [4, 1]], ["guard", "enemy_unit_acolyte", [4, 0]]],
    [["mage", "enemy_unit_acolyte", [3, 3]], ["guard", "enemy_unit_acolyte", [4, 2]], ["scout", "enemy_unit_acolyte", [2, 2]]],
  ] },
  { idle: 5, enemies: ["unit_guard_hp", "unit_scout_attack", "unit_class_mage", "unit_monk_defense"],
    level: 10, formation: [[6, 9], [5, 8], [4, 8], [2, 8]], seed: 22, turns: [
    [["guard", "+protect", [3, 8]], ["scout", "hide"]],
    [["mage", "+storm enemy_unit_guard_hp", [2, 5]], ["guard", "+walk", [5, 7]], ["scout", "enemy_mage", [4, 3]]],
    [["guard", "enemy_mage", [5, 5]], ["scout", "enemy_mage", [4, 4]]],
    [["fighter", "cut enemy_unit_monk_defense", [6, 6]], ["scout", "enemy_unit_monk_defense", [7, 5]], ["guard", "revive mage", [3, 5]]],
    [["fighter", "enemy_unit_monk_defense"], ["scout", "enemy_unit_monk_defense", [6, 4]], ["guard", "enemy_unit_scout_attack", [2, 5]]],
    [["guard", "enemy_unit_guard_hp", [1, 5]], ["scout", "+hide", [1, 4]]],
    [["guard", "enemy_unit_guard_hp", [0, 6]], ["fighter", "cut enemy_unit_scout_attack", [3, 5]], ["scout", "enemy_unit_scout_attack", [2, 6]]],
    [["guard", "enemy_unit_guard_hp", [1, 5]], ["scout", "enemy_unit_guard_hp"], ["fighter", "enemy_unit_guard_hp", [0, 6]]],
    [["fighter", "revive scout", [2, 5]], ["guard", "enemy_unit_guard_hp", [0, 6]]],
    [["fighter", "enemy_unit_guard_hp", [1, 5]], ["guard", "+bash enemy_unit_guard_hp"]],
  ] },
  { idle: 4, enemies: ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage", "unit_acolyte"],
    level: 10, formation: [[7, 9], [6, 9], [6, 8], [4, 9]], seed: 121, turns: [
    [["scout", "+hide", [3, 6]]],
    [["mage", [5, 3], [4, 6]], ["guard", "+protect", [6, 6]], ["scout", "enemy_fighter", [3, 4]]],
    [["mage", "+storm enemy_guard", [4, 4]], ["scout", "enemy_fighter", [0, 5]]],
    [["guard", "revive mage", [5, 4]], ["fighter", "cut enemy_scout", [6, 6]], ["scout", "enemy_fighter", [3, 3]]],
    [["fighter", "revive guard", [5, 3]], ["mage", [5, 0], [4, 3]], ["scout", "enemy_mage", [6, 1]]],
    [["mage", "enemy_mage", [6, 2]], ["guard", "+protect", [5, 2]], ["scout", "+hide", [8, 4]], ["fighter", "cut enemy_guard", [5, 7]]],
    [["fighter", "enemy_unit_acolyte", [7, 7]], ["mage", [8, 6], [7, 4]], ["guard", "enemy_scout", [7, 3]], ["scout", "enemy_unit_acolyte", [8, 6]]],
    [["fighter", "cut enemy_guard", [6, 8]], ["guard", "+protect", [8, 4]], ["scout", "enemy_guard", [7, 9]], ["mage", "enemy_guard", [7, 7]]],
    [["scout", "+hide", [6, 5]], ["mage", "+walk", [8, 5]], ["guard", "+walk", [6, 3]]],
    [["scout", "enemy_scout", [6, 1]], ["mage", [6, 3], [9, 4]]],
  ] },
  { hybrid: "knight", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 102, turns: [
    [["scout", "+hide", [2, 6]]],
    [["mage", "+storm enemy_guard", [3, 7]], ["fighter", "+walk", [7, 6]], ["guard", "+protect", [3, 8]], ["scout", "enemy_fighter", [1, 4]]],
    [["guard", "+walk", [5, 7]], ["fighter", "strike enemy_monk"], ["mage", [1, 4], [3, 5]]],
    [["fighter", [5, 5], [5, 6]], ["guard", "enemy_monk", [8, 7]], ["mage", "enemy_guard", [1, 6]]],
    [["mage", [5, 4], [2, 5]], ["fighter", [3, 6], [3, 7]], ["guard", "enemy_monk", [9, 9]]],
    [["fighter", "+walk", [7, 7]], ["guard", "enemy_monk", [8, 8]], ["mage", "+storm enemy_mage", [4, 5]]],
    [["fighter", "revive mage", [4, 6]], ["guard", "enemy_monk"]],
    [["guard", "enemy_monk", [9, 9]], ["fighter", "+walk", [8, 6]], ["mage", [5, 1], [6, 4]]],
    [["fighter", "strike enemy_monk", [8, 8]], ["guard", "enemy_monk"], ["mage", "+storm enemy_mage", [4, 3]]],
    [["fighter", "enemy_monk", [8, 6]], ["guard", "enemy_monk", [8, 8]]],
    [["guard", "+protect", [8, 5]], ["fighter", [5, 4], [5, 5]]],
  ] },
  { hybrid: "knight", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 22, turns: [
    [["guard", "+protect", [4, 7]], ["scout", "+hide", [4, 6]]],
    [["scout", "enemy_mage", [5, 2]], ["fighter", [6, 4], [5, 4]], ["guard", "+challenge", [4, 4]], ["mage", [2, 5], [4, 7]]],
    [["guard", "enemy_fighter"], ["fighter", "strike enemy_monk", [5, 6]], ["mage", "+storm enemy_guard", [3, 8]], ["scout", "+blink 4 3 3 3", [4, 1]]],
    [["scout", "enemy_monk", [2, 4]], ["mage", [3, 5], [2, 8]], ["fighter", "shieldbreaker enemy_guard", [3, 6]]],
    [["fighter", "revive guard", [5, 4]], ["mage", "enemy_monk", [2, 5]]],
  ] },
  { hybrid: "knight", level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 102, turns: [
    [["scout", "+hide", [2, 6]]],
    [["mage", [4, 3], [5, 6]], ["fighter", "strike enemy_mage", [5, 4]], ["guard", "+challenge", [2, 5]], ["scout", "+blink 6 3 7 3", [4, 3]]],
    [["mage", "+storm enemy_scout", [3, 5]], ["fighter", "shieldbreaker enemy_monk", [6, 2]], ["scout", "enemy_monk", [7, 1]], ["guard", "enemy_fighter"]],
    [["scout", "enemy_monk", [9, 0]], ["guard", "revive mage"], ["fighter", "strike enemy_monk", [8, 1]]],
    [["guard", "+challenge", [3, 7]], ["scout", "+blink 7 0 8 0", [6, 0]], ["fighter", "enemy_monk", [7, 1]]],
    [["fighter", "strike enemy_monk", [6, 2]], ["scout", "+hide"], ["guard", "enemy_fighter"]],
    [["scout", "+walk", [8, 5]], ["fighter", "+walk", [5, 3]]],
    [["fighter", [2, 5], [2, 4]], ["scout", "+blink 1 5 1 6", [3, 5]]],
    [["scout", "enemy_fighter", [4, 5]], ["fighter", [4, 3], [3, 3]]],
    [["fighter", "revive scout", [5, 5]]],
    [["scout", "+blink 5 4 4 4", [6, 4]], ["fighter", "shieldbreaker enemy_guard", [5, 3]]],
    [["fighter", "strike enemy_guard", [5, 5]], ["scout", "enemy_guard", [6, 4]]],
  ] },
  { hybrid: "sentinel", level: 10, formation: [[7, 9], [6, 9], [6, 8], [4, 9]], seed: 22, turns: [
    [["scout", "+hide", [3, 6]]],
    [["mage", [4, 2], [4, 6]], ["fighter", "+march 7 5"], ["guard", "+walk", [6, 6]], ["scout", "enemy_mage", [5, 3]]],
    [["scout", "enemy_mage", [6, 1]], ["fighter", "+march 4 5"], ["guard", "confront"], ["mage", "+storm enemy_fighter", [4, 7]]],
    [["fighter", "enemy_scout"], ["mage", [5, 4], [5, 8]], ["guard", "+bash enemy_scout", [5, 6]]],
    [["guard", "enemy_fighter"], ["fighter", "enemy_fighter", [6, 7]], ["mage", "enemy_fighter", [5, 7]]],
    [["guard", "enemy_monk"], ["fighter", "cut enemy_guard", [4, 8]], ["mage", "enemy_guard"]],
    [["mage", "enemy_guard", [3, 6]], ["guard", "enemy_monk", [6, 5]], ["fighter", "enemy_monk", [4, 5]]],
    [["fighter", "cut enemy_monk", [5, 3]], ["mage", [7, 3], [5, 5]], ["guard", "enemy_monk", [7, 3]]],
    [["guard", "revive fighter", [6, 3]], ["mage", "enemy_monk", [5, 4]]],
    [["fighter", "cut enemy_monk", [4, 4]]],
  ] },
  { hybrid: "sentinel", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 104, turns: [
    [["guard", "confront"], ["scout", "+hide", [4, 6]], ["mage", "+walk", [5, 6]], ["fighter", "+walk", [5, 4]]],
    [["mage", [3, 1], [3, 5]], ["fighter", "+spin 4 0", [5, 1]], ["guard", "+walk", [2, 5]], ["scout", "+blink 1 2 2 2", [3, 2]]],
    [["mage", "+storm enemy_scout", [5, 4]], ["fighter", "cut enemy_monk", [6, 0]], ["guard", "pin enemy_scout", [3, 3]]],
    [["mage", [2, 4], [3, 5]], ["fighter", "enemy_guard", [5, 0]], ["guard", "revive scout", [2, 1]]],
    [["fighter", "cut enemy_guard", [2, 0]], ["guard", "enemy_guard", [1, 1]], ["mage", "+walk", [3, 2]], ["scout", "+blink 0 0 0 1", [0, 2]]],
    [["mage", "enemy_guard", [2, 1]], ["guard", "pin enemy_guard"], ["fighter", "enemy_guard"], ["scout", "enemy_monk"]],
    [["scout", "enemy_monk"], ["mage", "+walk", [0, 2]]],
    [["scout", "enemy_monk"], ["guard", "enemy_monk", [1, 0]], ["mage", "enemy_monk", [1, 1]]],
    [["guard", "pin enemy_monk", [0, 0]]],
  ] },
  { hybrid: "sentinel", level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 22, turns: [
    [["guard", "confront"], ["scout", "+hide", [4, 6]]],
    [["scout", "+blink 5 3 5 2", [5, 4]], ["guard", "+walk", [3, 7]], ["fighter", "+spin 4 3", [4, 5]], ["mage", [3, 4], [5, 6]]],
    [["mage", "+storm enemy_monk", [2, 6]], ["scout", "enemy_scout", [3, 1]], ["guard", "pin enemy_monk", [6, 7]]],
    [["guard", "+bash enemy_monk", [7, 6]], ["mage", [2, 5], [0, 6]], ["scout", "enemy_fighter", [3, 4]]],
    [["guard", "enemy_monk", [6, 5]], ["mage", "+walk", [1, 6]], ["scout", "enemy_monk", [5, 6]]],
    [["scout", "+blink 8 6 9 6", [8, 7]], ["mage", [7, 6], [4, 6]]],
  ] },
  { hybrid: "paladin", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 106, turns: [
    [["guard", "aegis guard"], ["scout", "+hide", [4, 6]]],
    [["mage", "+storm enemy_guard", [3, 7]], ["guard", "+walk", [2, 7]], ["scout", "enemy_mage", [4, 1]]],
    [["fighter", "cut enemy_fighter", [4, 6]], ["scout", "enemy_fighter", [3, 5]], ["mage", "enemy_fighter", [4, 5]], ["guard", "enemy_scout", [4, 7]]],
    [["fighter", "revive mage"], ["scout", "enemy_scout", [4, 3]], ["guard", "+bash enemy_guard", [3, 5]]],
    [["guard", "revive mage", [4, 4]], ["fighter", "+walk", [6, 6]]],
    [["fighter", "cut enemy_scout", [7, 7]], ["guard", "+bash enemy_guard", [3, 4]], ["mage", [5, 7], [7, 5]]],
    [["guard", "enemy_monk"], ["fighter", "+walk", [4, 6]], ["mage", "+storm enemy_monk", [6, 4]]],
    [["guard", "enemy_guard", [3, 3]]],
    [["mage", [5, 0], [5, 3]], ["guard", "+walk", [4, 4]]],
    [["guard", "enemy_monk", [6, 4]], ["mage", "enemy_monk", [5, 4]]],
    [["guard", "enemy_monk", [5, 2]]],
    [["guard", "enemy_monk"]],
    [["guard", "enemy_monk"]],
    [["guard", "enemy_monk", [6, 3]]],
    [["guard", "enemy_monk"]],
  ] },
  { hybrid: "runeknight", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 22, turns: [
    [["guard", "elemental_shield guard"], ["scout", "+hide", [3, 6]], ["mage", "+walk", [2, 6]]],
    [["mage", [5, 3], [3, 5]], ["guard", "+walk", [4, 5]], ["scout", "enemy_mage", [5, 3]]],
    [["fighter", "cut enemy_scout", [4, 6]], ["guard", "enemy_scout", [3, 7]], ["mage", "enemy_scout", [4, 5]], ["scout", "enemy_fighter", [5, 0]]],
    [["guard", "enemy_guard", [2, 5]], ["scout", "enemy_monk", [6, 2]], ["fighter", "revive mage", [4, 4]]],
    [["fighter", "cut enemy_fighter", [5, 1]], ["mage", [5, 3], [6, 6]], ["guard", "enemy_guard"]],
    [["mage", "+walk", [5, 6]], ["fighter", "enemy_monk"], ["guard", "enemy_guard"]],
    [["fighter", "cut enemy_monk", [4, 0]], ["guard", "enemy_guard", [1, 3]], ["mage", [5, 1], [5, 4]]],
    [["mage", "+storm enemy_monk", [7, 4]], ["guard", "enemy_guard", [0, 4]], ["fighter", "enemy_monk", [6, 0]]],
    [["guard", "enemy_guard", [1, 3]], ["fighter", "enemy_monk", [7, 2]]],
    [["fighter", "cut enemy_monk"], ["guard", "+bash enemy_guard", [0, 2]]],
    [["fighter", "enemy_monk", [6, 1]], ["guard", "enemy_guard", [1, 3]]],
    [["guard", "+bash enemy_guard", [2, 2]], ["fighter", "+walk", [4, 2]]],
    [["guard", "enemy_guard", [1, 3]], ["fighter", "cut enemy_guard", [2, 2]]],
    [["guard", "revive fighter", [3, 2]]],
    [["fighter", "enemy_guard", [1, 1]]],
  ] },
  { hybrid: "battlemage", level: 10, formation: [[5, 9], [3, 8], [2, 8], [2, 9]], seed: 22, turns: [
    [["guard", "+protect"], ["scout", "hide"]],
    [["guard", "+walk", [4, 6]], ["fighter", "spell enemy_mage", [5, 5]], ["scout", "enemy_fighter", [2, 3]], ["mage", "+storm enemy_fighter", [2, 6]]],
    [["scout", "enemy_monk", [4, 3]], ["guard", "revive fighter", [4, 4]], ["mage", [6, 5], [4, 5]]],
    [["mage", "enemy_guard", [3, 3]], ["guard", "+protect"], ["scout", "enemy_monk", [3, 1]], ["fighter", [6, 8], [5, 8]]],
    [["guard", "enemy_guard", [5, 3]], ["scout", "enemy_monk", [0, 1]], ["fighter", [4, 4], [5, 4]], ["mage", [3, 3], [1, 4]]],
    [["mage", "enemy_guard", [3, 4]], ["guard", "+protect", [3, 3]]],
    [["mage", [4, 2], [4, 6]], ["guard", "enemy_monk", [4, 2]]],
    [["guard", "enemy_monk"], ["mage", "+walk", [3, 4]]],
    [["mage", [3, 3], [2, 2]]],
  ] },
  { hybrid: "trickster", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 113, turns: [
    [["scout", "+hide", [4, 5]], ["guard", "+protect", [6, 7]]],
    [["mage", "+storm enemy_fighter", [2, 7]], ["scout", "ice enemy_mage", [4, 2]]],
    [["scout", "enemy_monk"], ["mage", [3, 3], [3, 7]], ["guard", "+protect", [4, 8]], ["fighter", "enemy_fighter", [3, 6]]],
    [["guard", "enemy_scout", [5, 6]], ["mage", "+attack enemy_scout 2 9"], ["fighter", "enemy_scout"]],
    [["mage", "+cross 2 5 5 9"], ["fighter", "revive scout", [4, 3]], ["guard", "+bash enemy_fighter", [3, 6]]],
    [["scout", "enemy_monk", [3, 1]], ["guard", "revive fighter", [3, 3]], ["mage", "+walk", [4, 7]]],
    [["scout", "enemy_monk"], ["mage", [5, 1], [5, 5]], ["fighter", "cut enemy_guard"], ["guard", "enemy_guard", [5, 2]]],
    [["guard", "enemy_monk", [4, 1]], ["fighter", "enemy_monk", [5, 0]], ["mage", "enemy_monk", [5, 3]]],
    [["fighter", "cut enemy_guard"], ["mage", [3, 0], [3, 4]], ["guard", "enemy_guard", [3, 0]]],
    [["guard", "enemy_guard", [4, 1]], ["fighter", "enemy_guard"]],
  ] },
  { hybrid: "sage", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 104, turns: [
    [["scout", "+hide", [2, 6]]],
    [["mage", [4, 3], [4, 7]], ["guard", "+protect", [3, 7]], ["scout", "enemy_mage", [4, 3]]],
    [["mage", "dispel enemy_scout", [5, 6]], ["scout", "enemy_mage", [6, 3]], ["guard", "+walk", [5, 7]]],
    [["mage", [4, 5], [7, 6]], ["fighter", "+walk", [8, 6]], ["guard", "enemy_scout", [5, 6]]],
    [["guard", "revive scout", [6, 4]], ["mage", "enemy_monk", [5, 7]], ["fighter", "cut enemy_monk", [5, 6]]],
    [["scout", "enemy_fighter", [8, 3]], ["mage", [4, 8], [7, 7]], ["guard", "enemy_fighter", [6, 3]], ["fighter", "enemy_fighter", [7, 4]]],
    [["guard", "enemy_guard", [6, 6]], ["fighter", "revive mage", [7, 6]], ["scout", "enemy_scout", [8, 8]]],
    [["mage", [4, 6], [6, 7]], ["guard", "+protect"], ["fighter", "cut enemy_monk", [6, 8]]],
    [["mage", "enemy_monk", [7, 9]], ["fighter", "enemy_scout", [5, 7]], ["guard", "+bash enemy_monk", [6, 8]]],
    [["mage", [7, 9], [9, 9]], ["fighter", "cut enemy_monk", [5, 9]], ["guard", "enemy_monk", [7, 9]]],
    [["fighter", "enemy_monk"]],
  ] },
  { hybrid: "summoner", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 22, turns: [
    [["scout", "+hide", [2, 6]]],
    [["mage", "summon 4 5", [4, 6]], ["fire", "enemy_mage", [4, 4]], ["guard", "+protect", [3, 6]], ["scout", "enemy_mage", [5, 4]]],
    [["mage", [5, 2], [5, 6]], ["scout", "+hide"], ["fighter", "+walk", [5, 7]]],
    [["mage", "enemy_fighter", [6, 6]], ["scout", "enemy_monk", [6, 0]], ["fighter", "cut enemy_fighter", [5, 6]], ["guard", "enemy_fighter", [4, 7]]],
    [["fighter", "revive mage", [7, 6]], ["guard", "+bash enemy_fighter", [5, 5]], ["scout", "enemy_monk"]],
    [["mage", [5, 1], [6, 4]], ["guard", "enemy_scout", [6, 6]], ["scout", "enemy_monk"], ["fighter", "cut enemy_scout", [5, 5]]],
    [["scout", "enemy_monk", [4, 1]], ["guard", "revive mage", [6, 5]], ["fighter", "enemy_guard", [7, 3]]],
    [["mage", [5, 0], [5, 4]], ["fighter", "enemy_guard", [6, 1]], ["guard", "+protect", [5, 5]]],
    [["mage", "enemy_scout", [4, 2]], ["guard", "enemy_scout", [5, 4]]],
  ] },
  { hybrid: "summoner", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], seed: 22, turns: [
    [["scout", "+hide", [2, 6]]],
    [["mage", "summon ice 3 6", [4, 6]], ["ice", "spike 3 5"], ["guard", "+protect", [3, 7]], ["scout", "enemy_mage", [5, 4]]],
    [["mage", [2, 3], [2, 5]], ["ice", "enemy_mage", [3, 5]]],
    [["mage", "enemy_fighter", [2, 6]], ["ice", "enemy_fighter", [1, 6]], ["scout", "enemy_fighter", [2, 5]], ["guard", "+protect", [2, 7]]],
    [["mage", [2, 5], [3, 8]], ["ice", "enemy_scout", [3, 5]], ["guard", "revive scout", [2, 6]], ["fighter", "cut enemy_guard", [7, 6]]],
    [["mage", "+walk", [5, 7]], ["ice", "enemy_monk"], ["fighter", "enemy_guard", [8, 5]], ["guard", "enemy_monk", [1, 4]]],
    [["guard", "enemy_scout", [0, 3]], ["fighter", "revive mage", [5, 6]]],
    [["mage", [1, 4], [3, 6]], ["fighter", "cut enemy_guard", [7, 7]], ["guard", "enemy_monk", [1, 4]]],
    [["mage", "enemy_scout", [4, 4]], ["guard", "enemy_monk", [1, 3]], ["fighter", "enemy_guard", [7, 9]]],
    [["mage", [2, 1], [3, 4]], ["guard", "enemy_monk", [0, 1]], ["fighter", "cut enemy_guard", [8, 8]]],
    [["mage", "+walk", [3, 1]], ["fighter", "enemy_guard", [7, 7]], ["guard", "enemy_monk"]],
    [["mage", [1, 0], [3, 2]]],
  ] },
  { hybrid: "knight", level: 20, formation: [[4, 8], [5, 9], [6, 8], [5, 8]], seed: 22, turns: [
    [["scout", "+hide", [3, 6]]],
    [["mage", [4, 2], [5, 5]], ["fighter", [2, 5], [3, 5]], ["guard", "+protect", [5, 6]], ["scout", "enemy_mage", [5, 3]]],
    [["guard", "revive mage"], ["fighter", "shieldbreaker enemy_scout", [6, 6]], ["scout", "enemy_scout", [6, 4]]],
    [["fighter", "strike enemy_monk", [4, 7]], ["scout", "+blink 4 2 4 1", [3, 2]], ["guard", "+challenge", [4, 4]]],
    [["scout", "enemy_fighter", [5, 3]], ["guard", "+bash enemy_monk"], ["fighter", [6, 4], [6, 5]]],
    [["fighter", [6, 3], [7, 3]], ["scout", "enemy_monk", [7, 4]], ["guard", "enemy_monk", [6, 5]]],
    [["fighter", "shieldbreaker enemy_monk", [5, 4]], ["guard", "+challenge", [5, 3]], ["scout", "+blink 6 4 7 4", [7, 5]]],
    [["guard", "enemy_monk", [6, 2]], ["fighter", "strike enemy_guard", [5, 3]], ["scout", "enemy_guard", [4, 4]]],
  ] },
  { hybrid: "sentinel", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 104, turns: [
    [["guard", "confront"], ["scout", "+hide", [4, 6]], ["mage", "+walk", [5, 6]], ["fighter", "+walk", [5, 4]]],
    [["mage", [3, 1], [3, 5]], ["fighter", "+spin 4 0", [5, 1]], ["guard", "+walk", [2, 5]], ["scout", "+blink 1 2 2 2", [3, 2]]],
    [["mage", "+storm enemy_scout", [5, 4]], ["fighter", "cut enemy_monk", [6, 0]], ["guard", "pin enemy_scout", [3, 3]]],
    [["mage", [2, 4], [3, 5]], ["fighter", "enemy_guard", [5, 0]], ["guard", "revive scout", [2, 1]]],
    [["fighter", "cut enemy_guard", [2, 0]], ["guard", "enemy_guard", [1, 1]], ["mage", "+walk", [3, 2]], ["scout", "+blink 0 0 0 1", [0, 2]]],
    [["mage", "enemy_guard", [2, 1]], ["guard", "pin enemy_guard"], ["fighter", "enemy_guard"], ["scout", "enemy_monk"]],
    [["scout", "enemy_monk"], ["mage", "+walk", [0, 2]]],
    [["scout", "enemy_monk"], ["guard", "enemy_monk", [1, 0]], ["mage", "enemy_monk", [1, 1]]],
    [["guard", "pin enemy_monk", [0, 0]]],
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
    [["guard", "aegis guard"], ["scout", "+hide", [4, 6]]],
    [["fighter", "+spin 4 3", [5, 4]], ["mage", [5, 4], [5, 8]], ["scout", "+blink 2 3 1 3", [2, 4]]],
    [["mage", "+walk", [5, 5]], ["guard", "+walk", [2, 7]], ["fighter", "enemy_scout", [2, 4]]],
    [["mage", [1, 5], [3, 5]], ["fighter", "enemy_fighter"], ["guard", "enemy_guard", [1, 6]]],
    [["mage", "+storm enemy_guard", [3, 4]], ["guard", "+bash enemy_guard", [1, 4]]],
    [["fighter", "cut enemy_monk", [1, 2]], ["guard", "judgment_strike enemy_guard", [0, 2]], ["mage", [1, 3], [4, 2]]],
    [["mage", "enemy_monk", [3, 3]], ["guard", "+walk", [2, 3]]],
    [["mage", [4, 2], [5, 4]], ["guard", "enemy_monk", [2, 2]]],
    [["mage", "+walk", [3, 5]], ["guard", "enemy_monk", [3, 1]]],
    [["guard", "enemy_monk", [4, 0]], ["mage", [2, 0], [2, 4]]],
  ] },
  { origin: "unit_acolyte", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], seed: 102, turns: [
    [["unit_acolyte", "+aegis"], ["fighter", "+walk", [3, 5]], ["mage", [5, 1], [5, 5]], ["scout", "+hide"]],
    [["unit_acolyte", "mend mage", [5, 6]], ["mage", "+storm enemy_monk", [7, 4]], ["scout", "+walk", [4, 4]], ["fighter", "+spin 3 0", [3, 1]]],
    [["unit_acolyte", "judgment_strike enemy_monk", [6, 4]], ["scout", "+blink 6 0 7 0", [4, 0]], ["mage", [9, 1], [6, 2]]],
    [["unit_acolyte", "enemy_monk", [7, 4]], ["mage", "enemy_monk", [7, 1]], ["scout", "revive fighter", [3, 1]]],
    [["unit_acolyte", "enemy_monk", [7, 2]], ["mage", [2, 2], [5, 2]], ["fighter", "+spin 8 0", [7, 0]], ["scout", "enemy_monk", [7, 1]]],
    [["unit_acolyte", "enemy_guard", [6, 2]], ["fighter", "cut enemy_guard", [5, 0]], ["mage", "enemy_guard", [6, 0]], ["scout", "+blink 4 2 3 2", [5, 2]]],
    [["unit_acolyte", "enemy_fighter", [4, 1]]],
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

test.each([[1,6],[5,5],[10,4],[20,4],[30,5],[40,5]])("idle loss at level %i", (level, turn) => {
  let state = fieldLineup({ ...base, enemySeed: 22 }, 4, party, level, {}, promoted, {}, enemyFor(base, level));
  for (let i = 0; i < 20 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn });
  const hashes: Record<number, string> = {
    1: "6392079bb41e0bb3d841d882856ca4e744c98c4a21b65507aeebcf05e327fa85",
    5: "6f204058fdd1af7cc0edc503e0b4f2b9619582d28f661aa75b506621b5d4bd10",
    10: "a9da02cbf3484dd6ba8172f7226af2d9e27d5952924e2aefcf367e9e0945fa37",
    20: "d1213a28dc15bdbca4f8db6dc00e517235fbaace9427e227180111fb81997a29",
    30: "118a5c7eb197075cadac0cbdbb7de3b4811aad8244e98b7f8bbe3284abb17e50",
    40: "6f545964e119e5831a2f63209cc2a7ee265cc67ee8e0adab64d495792283adb9",
  };
  expect(createHash("sha256").update(JSON.stringify(state.log)).digest("hex")).toBe(hashes[level]);
});

test.each(routes.filter(r => r.enemies))("priority idle against $enemies", ({ enemies, idle }) => {
  const enemy = { ...enemyFor(base, 10), chosen: enemies! };
  let state = fieldLineup({ ...base, rules: { ...base.rules, enemy_ai: "priority" } }, 4, party, 10, {}, promoted, {}, enemy);
  for (let i = 0; i < 30 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn: idle });
});
