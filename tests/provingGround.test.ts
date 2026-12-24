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
type Route = { hybrid?: "knight" | "sentinel" | "paladin" | "runeknight" | "battlemage" | "trickster" | "sage" | "summoner"; idle?: number; enemies?: string[]; monk?: boolean; level: number; formation: Square[]; turns: Action[][] };

const routes: Route[] = [
  { level: 1, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], turns: [
    [["guard", "raise"], ["scout", "hide"]],
    [["guard", "raise"], ["scout", "enemy_mage", [6, 3]], ["mage", [5, 2], [5, 6]]],
    [["scout", "enemy_mage", [4, 4]], ["mage", "enemy_scout", [4, 5]], ["fighter", [5, 6], [4, 6]], ["guard", "enemy_scout", [5, 6]]],
    [["fighter", [5, 5], [6, 5]], ["mage", [5, 5], [4, 7]], ["scout", "enemy_fighter"], ["guard", "enemy_fighter", [6, 4]]],
    [["guard", "revive scout", [4, 3]], ["fighter", "enemy_guard", [7, 3]], ["mage", "enemy_monk"], ["scout", "enemy_guard", [5, 3]]],
    [["fighter", [6, 5], [7, 5]], ["guard", "revive mage", [4, 6]], ["mage", [6, 6], [4, 5]], ["scout", "enemy_guard", [6, 7]]],
    [["scout", "enemy_monk", [5, 6]], ["fighter", "enemy_monk", [6, 7]], ["guard", "enemy_monk", [5, 8]], ["mage", "enemy_monk", [4, 7]]],
  ] },
  { level: 5, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], turns: [
    [["guard", "raise"], ["scout", "hide"]],
    [["guard", "raise"], ["scout", "enemy_mage", [6, 3]], ["mage", [5, 2], [5, 6]]],
    [["scout", "enemy_mage", [3, 5]], ["guard", "enemy_scout", [4, 5]], ["mage", "enemy_monk", [6, 4]], ["fighter", [5, 6], [4, 6]]],
    [["guard", "revive mage", [6, 5]], ["mage", [6, 4], [6, 7]], ["fighter", "enemy_scout", [6, 4]], ["scout", "enemy_monk", [5, 5]]],
    [["mage", "enemy_fighter", [8, 6]], ["scout", "enemy_fighter", [7, 6]], ["guard", "enemy_monk", [4, 5]], ["fighter", "enemy_guard", [8, 4]]],
    [["mage", [6, 4], [9, 5]], ["scout", "enemy_monk", [7, 3]], ["fighter", "enemy_monk", [6, 2]], ["guard", "enemy_guard", [6, 4]]],
  ] },
  { level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [4, 3], [4, 7]], ["guard", "hold"]],
    [["mage", "enemy_monk", [5, 6]], ["scout", "enemy_mage", [3, 5]]],
    [["mage", [5, 6], [6, 4]], ["guard", "revive scout", [3, 6]], ["scout", "enemy_guard", [4, 7]], ["fighter", "cut enemy_scout", [6, 7]]],
    [["fighter", "revive mage", [7, 4]], ["scout", "enemy_fighter", [4, 4]], ["guard", "enemy_fighter", [5, 5]], ["mage", "enemy_monk"]],
    [["fighter", "cut enemy_monk", [6, 6]], ["scout", "enemy_monk", [7, 5]]],
  ] },
  { level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [4, 3], [4, 7]], ["fighter", "cut enemy_mage", [5, 4]]],
    [["guard", "revive mage", [3, 7]], ["fighter", "enemy_scout", [5, 8]], ["scout", "enemy_scout", [4, 9]], ["mage", "enemy_scout", [3, 8]]],
    [["fighter", "cut enemy_fighter", [2, 7]], ["scout", "enemy_fighter", [2, 9]], ["mage", [3, 5], [2, 6]], ["guard", "enemy_guard"]],
    [["scout", "enemy_monk", [3, 5]], ["fighter", "revive mage", [2, 5]], ["mage", "enemy_guard", [1, 6]], ["guard", "enemy_monk"]],
    [["guard", "enemy_monk", [3, 6]], ["scout", "enemy_monk", [2, 7]], ["fighter", "cut enemy_monk"], ["mage", "enemy_monk", [3, 7]]],
  ] },
  { level: 30, formation: [[4, 8], [5, 9], [6, 8], [5, 8]], turns: [
    [["mage", [5, 1], [5, 5]], ["guard", "fortify"], ["scout", "hide"]],
    [["mage", "enemy_mage", [4, 3]], ["fighter", "cut enemy_scout", [5, 5]], ["guard", "raise"], ["scout", "enemy_monk", [6, 4]]],
    [["guard", "enemy_scout", [5, 7]], ["scout", "enemy_fighter", [3, 4]], ["fighter", "enemy_scout", [6, 6]]],
    [["scout", "enemy_fighter", [6, 3]], ["fighter", "revive mage", [5, 3]], ["mage", [6, 5], [5, 4]], ["guard", "enemy_monk", [5, 5]]],
    [["scout", "enemy_monk", [4, 5]], ["fighter", "cut enemy_monk", [5, 6]], ["guard", "enemy_monk", [3, 6]], ["mage", "enemy_monk", [3, 5]]],
    [["guard", "enemy_guard", [4, 4]], ["mage", [5, 3], [2, 4]], ["scout", "enemy_guard", [5, 3]], ["fighter", "enemy_guard", [6, 4]]],
  ] },
  { level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [4, 3], [4, 7]], ["guard", "raise"], ["fighter", "enemy_mage", [5, 4]]],
    [["scout", "revive mage", [5, 7]], ["mage", "enemy_scout"], ["fighter", "cut enemy_scout", [5, 8]], ["guard", "enemy_scout", [4, 9]]],
    [["mage", [4, 6], [3, 5]], ["scout", "enemy_fighter", [4, 5]], ["guard", "enemy_monk", [5, 7]], ["fighter", "enemy_monk", [6, 8]]],
    [["scout", "enemy_monk", [6, 6]], ["fighter", "cut enemy_monk"], ["guard", "revive mage", [4, 5]], ["mage", "enemy_guard", [2, 5]]],
    [["fighter", "enemy_monk", [5, 7]], ["scout", "enemy_monk"]],
  ] },
  { monk: true, level: 10, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [],
    [["unit_monk", "slam enemy_scout", [5, 8]], ["scout", "enemy_mage", [6, 6]], ["fighter", "cut enemy_scout", [6, 7]]],
    [["guard", "enemy_fighter", [4, 7]], ["unit_monk", "revive fighter", [7, 7]], ["scout", "enemy_monk", [8, 6]], ["fighter", "enemy_fighter"]],
    [["guard", "enemy_fighter", [5, 6]], ["unit_monk", "revive scout", [8, 5]], ["fighter", "cut enemy_fighter", [4, 7]], ["scout", "enemy_fighter", [5, 8]]],
    [["scout", "enemy_monk", [6, 5]], ["unit_monk", "enemy_monk"], ["guard", "enemy_monk", [7, 6]], ["fighter", "enemy_guard", [5, 8]]],
    [["guard", "enemy_monk"], ["unit_monk", "enemy_monk", [7, 4]], ["scout", "enemy_monk", [8, 5]]],
    [["guard", "enemy_guard", [6, 5]], ["scout", "enemy_guard", [5, 4]], ["unit_monk", "enemy_guard"]],
    [["guard", "enemy_guard"], ["unit_monk", "enemy_guard"]],
    [["guard", "enemy_guard", [5, 4]], ["unit_monk", "enemy_guard"]],
  ] },
  { monk: true, level: 20, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [],
    [["unit_monk", "slam enemy_scout", [7, 8]], ["scout", "enemy_mage", [6, 6]], ["guard", "enemy_scout", [5, 8]], ["fighter", "cut enemy_fighter", [5, 6]]],
    [["guard", "revive fighter", [4, 6]], ["unit_monk", "enemy_scout", [8, 7]], ["fighter", "enemy_scout", [7, 8]], ["scout", "enemy_fighter", [7, 5]]],
    [["scout", "enemy_monk", [7, 3]], ["fighter", "cut enemy_guard"], ["unit_monk", "slam enemy_guard"], ["guard", "enemy_guard", [6, 7]]],
    [["guard", "enemy_monk", [5, 6]], ["fighter", "revive scout", [7, 4]], ["scout", "enemy_monk", [5, 4]]],
    [["scout", "enemy_monk"], ["fighter", "cut enemy_monk"], ["guard", "enemy_monk", [6, 5]]],
  ] },
  { monk: true, level: 30, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [],
    [["scout", "enemy_mage", [5, 4]]],
    [["fighter", "cut enemy_scout"], ["scout", "enemy_mage", [6, 4]], ["unit_monk", "slam enemy_scout", [7, 8]], ["guard", "enemy_scout", [5, 8]]],
    [["fighter", "enemy_guard", [4, 7]], ["guard", "enemy_monk", [4, 6]], ["unit_monk", "enemy_guard", [6, 7]]],
    [["guard", "revive scout", [5, 4]], ["fighter", "cut enemy_fighter", [5, 6]], ["scout", "enemy_fighter", [6, 5]], ["unit_monk", "slam enemy_guard"]],
    [["scout", "enemy_monk", [3, 6]], ["guard", "revive fighter", [5, 5]], ["fighter", "enemy_monk", [4, 5]], ["unit_monk", "enemy_monk", [5, 6]]],
    [["unit_monk", "slam enemy_monk"], ["guard", "enemy_monk", [4, 7]], ["fighter", "cut enemy_guard", [2, 7]], ["scout", "enemy_guard", [3, 8]]],
    [["unit_monk", "enemy_monk", [3, 6]], ["fighter", "enemy_monk"], ["scout", "enemy_monk", [2, 5]]],
  ] },
  { monk: true, level: 40, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [],
    [["scout", "enemy_mage", [5, 4]]],
    [["guard", "enemy_scout", [5, 8]], ["scout", "enemy_mage", [7, 5]], ["fighter", "cut enemy_scout", [7, 8]], ["unit_monk", "slam enemy_scout", [6, 7]]],
    [["guard", "enemy_monk", [4, 6]], ["fighter", "revive scout", [7, 6]], ["scout", "enemy_monk", [5, 5]], ["unit_monk", "enemy_monk", [5, 7]]],
    [["guard", "revive scout", [4, 5]], ["fighter", "cut enemy_guard", [7, 4]], ["unit_monk", "slam enemy_guard", [6, 5]], ["scout", "enemy_guard", [6, 3]]],
    [["fighter", "enemy_fighter", [4, 3]], ["guard", "enemy_fighter", [5, 4]], ["scout", "enemy_fighter", [5, 2]], ["unit_monk", "enemy_fighter", [6, 3]]],
    [["guard", "enemy_monk", [7, 4]], ["fighter", "cut enemy_monk", [7, 2]], ["scout", "enemy_monk", [8, 3]], ["unit_monk", "slam enemy_monk"]],
  ] },
  { idle: 11, enemies: ["unit_fighter", "unit_guard", "unit_acolyte"],
    level: 10, formation: [[2, 8], [6, 8], [3, 8], [4, 8]], turns: [
    [["mage", [4, 1], [4, 5]]],
    [["scout", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_fighter", [3, 5]], ["mage", "enemy_fighter", [5, 4]]],
    [["guard", "fortify"], ["mage", [3, 3], [6, 3]], ["scout", "enemy_unit_acolyte", [3, 2]], ["fighter", "enemy_unit_acolyte", [4, 3]]],
    [["fighter", "cut enemy_guard", [1, 2]], ["guard", "hold"], ["scout", "enemy_guard", [2, 1]], ["mage", "enemy_guard", [4, 2]]],
  ] },
  { idle: 5, enemies: ["unit_guard_hp", "unit_scout_attack", "unit_class_mage", "unit_monk_defense"],
    level: 10, formation: [[6, 9], [5, 8], [4, 8], [2, 8]], turns: [
    [],
    [["scout", "enemy_mage", [5, 4]], ["mage", [4, 3], [4, 7]]],
    [["guard", "enemy_unit_scout_attack", [5, 6]], ["mage", "enemy_unit_guard_hp", [3, 5]], ["fighter", "cut enemy_unit_scout_attack", [4, 7]], ["scout", "enemy_unit_scout_attack", [4, 5]]],
    [["fighter", "enemy_unit_monk_defense", [2, 6]], ["mage", [2, 4], [3, 7]], ["guard", "enemy_unit_monk_defense", [3, 5]], ["scout", "enemy_unit_monk_defense", [1, 5]]],
    [["mage", "enemy_unit_monk_defense", [3, 4]], ["scout", "enemy_unit_monk_defense", [4, 5]], ["fighter", "cut enemy_unit_guard_hp", [2, 4]], ["guard", "enemy_unit_guard_hp", [1, 5]]],
  ] },
  { idle: 4, enemies: ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage", "unit_acolyte"],
    level: 10, formation: [[7, 9], [6, 9], [6, 8], [4, 9]], turns: [
    [],
    [["scout", "enemy_unit_acolyte", [6, 4]], ["guard", "fortify"], ["mage", [5, 5], [5, 9]]],
    [["fighter", "cut enemy_mage", [7, 5]], ["mage", "enemy_scout", [6, 8]], ["scout", "enemy_mage", [7, 3]], ["guard", "enemy_scout", [5, 9]]],
    [["scout", "enemy_fighter", [6, 6]], ["guard", "revive mage", [5, 8]], ["mage", [7, 7], [5, 9]], ["fighter", "enemy_fighter", [6, 8]]],
    [["fighter", "revive scout", [7, 6]], ["guard", "enemy_unit_acolyte", [5, 7]], ["scout", "enemy_unit_acolyte", [4, 6]], ["mage", "enemy_unit_acolyte", [4, 7]]],
    [["fighter", "cut enemy_guard", [5, 5]], ["scout", "enemy_guard", [4, 4]], ["guard", "enemy_guard", [4, 6]], ["mage", [3, 5], [2, 7]]],
  ] },
  { hybrid: "knight", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["guard", "hold"], ["mage", [4, 3], [4, 7]]],
    [["scout", "enemy_mage", [4, 6]], ["mage", "enemy_mage", [5, 6]], ["fighter", [6, 5], [6, 6]]],
    [["guard", "enemy_scout", [4, 8]], ["scout", "enemy_fighter", [2, 6]], ["fighter", "strike enemy_scout", [4, 6]], ["mage", [3, 7], [5, 9]]],
    [["guard", "revive scout", [3, 6]], ["fighter", "enemy_scout", [6, 8]], ["mage", "enemy_guard"], ["scout", "enemy_guard", [3, 9]]],
    [["fighter", "revive mage", [5, 8]], ["mage", "enemy_fighter", [4, 7]], ["scout", "enemy_monk", [5, 7]], ["guard", "enemy_monk", [6, 6]]],
    [["guard", "enemy_monk"], ["mage", [7, 7], [6, 8]], ["scout", "enemy_monk", [7, 7]], ["fighter", "strike enemy_monk", [5, 7]]],
  ] },
  { hybrid: "knight", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [4, 3], [4, 7]], ["guard", "raise"], ["fighter", "enemy_mage", [5, 4]]],
    [["fighter", "strike enemy_scout", [5, 8]], ["scout", "enemy_fighter", [3, 6]], ["guard", "revive mage", [3, 7]]],
    [["fighter", "revive mage", [4, 8]], ["mage", [2, 5]], ["scout", "enemy_scout", [1, 6]], ["guard", "enemy_fighter", [3, 6]]],
    [["mage", "enemy_fighter", [6, 6]], ["scout", "enemy_monk", [3, 4]], ["fighter", "strike enemy_monk", [4, 5]], ["guard", "enemy_monk"]],
    [["scout", "enemy_monk", [2, 8]], ["mage", [2, 5], [5, 5]], ["fighter", "enemy_guard", [2, 3]], ["guard", "enemy_monk", [3, 7]]],
    [["guard", "enemy_monk"], ["scout", "enemy_monk", [1, 7]]],
  ] },
  { hybrid: "knight", level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [4, 3], [4, 7]], ["fighter", "strike enemy_mage", [5, 4]]],
    [["guard", "revive mage", [3, 7]], ["mage", "enemy_scout", [2, 8]], ["scout", "enemy_scout", [4, 9]], ["fighter", "enemy_scout", [5, 8]]],
    [["guard", "enemy_monk", [4, 6]], ["fighter", "strike enemy_fighter", [3, 7]], ["scout", "enemy_fighter", [1, 7]], ["mage", [3, 5]]],
    [["fighter", "enemy_monk", [2, 6]], ["guard", "enemy_monk", [3, 7]], ["scout", "enemy_monk", [3, 5]], ["mage", "enemy_guard", [2, 5]]],
    [["guard", "enemy_monk", [4, 5]], ["mage", [4, 3], [2, 4]], ["scout", "enemy_monk", [5, 4]]],
  ] },
  { hybrid: "sentinel", level: 10, formation: [[7, 9], [6, 9], [6, 8], [4, 9]], turns: [
    [],
    [["scout", "enemy_monk", [6, 4]], ["mage", [4, 5], [5, 7]]],
    [["fighter", "cut enemy_scout", [5, 9]], ["guard", "enemy_scout", [4, 8]], ["mage", "enemy_scout", [4, 7]], ["scout", "enemy_mage", [4, 3]]],
    [["fighter", "revive mage", [3, 7]], ["guard", "enemy_fighter", [5, 6]], ["mage", [5, 3], [5, 5]], ["scout", "enemy_fighter", [4, 5]]],
    [["fighter", "enemy_guard", [3, 4]], ["guard", "revive scout", [3, 5]], ["mage", "enemy_guard", [5, 3]], ["scout", "enemy_guard", [4, 3]]],
    [["mage", [5, 4], [5, 2]], ["fighter", "cut enemy_monk", [5, 3]], ["scout", "enemy_monk", [7, 3]]],
    [["fighter", "enemy_monk"], ["mage", "enemy_monk", [5, 4]]],
  ] },
  { hybrid: "sentinel", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "confront"]],
    [["mage", [4, 3], [4, 7]], ["guard", "confront"], ["fighter", "cut enemy_mage", [5, 4]]],
    [["guard", "revive mage", [3, 7]], ["mage", "enemy_scout", [6, 8]], ["scout", "enemy_scout", [4, 9]], ["fighter", "enemy_scout", [5, 8]]],
    [["scout", "enemy_fighter", [6, 6]], ["fighter", "cut enemy_fighter", [5, 7]], ["guard", "enemy_guard", [4, 6]], ["mage", [7, 7], [7, 9]]],
    [["fighter", "revive mage", [6, 9]], ["guard", "enemy_guard", [5, 7]], ["scout", "enemy_monk", [7, 7]], ["mage", "enemy_guard", [5, 8]]],
    [["mage", [5, 8], [2, 8]], ["guard", "enemy_monk", [6, 7]], ["fighter", "cut enemy_monk", [5, 8]], ["scout", "enemy_monk", [6, 9]]],
  ] },
  { hybrid: "sentinel", level: 40, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "confront"]],
    [["mage", [4, 3], [4, 7]], ["guard", "confront"], ["fighter", "cut enemy_mage", [5, 4]]],
    [["guard", "revive mage", [3, 7]], ["mage", "enemy_scout", [6, 8]], ["scout", "enemy_scout", [4, 9]], ["fighter", "enemy_scout", [5, 8]]],
    [["mage", [6, 6], [4, 7]], ["guard", "enemy_fighter", [5, 7]], ["scout", "enemy_fighter", [7, 7]], ["fighter", "cut enemy_monk", [6, 6]]],
    [["fighter", "revive mage", [4, 8]], ["mage", "enemy_guard", [5, 5]], ["guard", "enemy_monk", [6, 6]], ["scout", "enemy_monk", [8, 6]]],
    [["scout", "enemy_monk", [7, 5]], ["mage", [6, 4], [7, 6]], ["fighter", "cut enemy_guard", [4, 6]], ["guard", "enemy_guard", [5, 7]]],
  ] },
  { hybrid: "paladin", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], turns: [
    [["scout", "hide"], ["guard", "aegis guard"]],
    [["mage", [2, 3], [2, 7]], ["scout", "enemy_mage", [5, 4]], ["guard", "raise"]],
    [["guard", "enemy_scout", [2, 9]], ["fighter", "cut enemy_mage", [5, 5]], ["mage", "enemy_fighter", [3, 5]], ["scout", "enemy_fighter", [3, 4]]],
    [["fighter", "revive mage", [3, 6]], ["scout", "enemy_monk", [6, 2]], ["guard", "enemy_scout", [2, 6]], ["mage", [1, 5], [3, 3]]],
    [["mage", "enemy_monk", [4, 5]], ["guard", "revive fighter"], ["scout", "enemy_monk", [5, 3]], ["fighter", "enemy_monk", [4, 4]]],
    [["mage", [3, 5], [5, 5]], ["scout", "enemy_guard", [2, 5]], ["guard", "enemy_monk", [2, 4]], ["fighter", "cut enemy_guard", [4, 5]]],
  ] },
  { hybrid: "runeknight", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], turns: [
    [["scout", "hide"], ["guard", "elemental_shield guard"]],
    [["scout", "enemy_mage", [5, 4]], ["mage", [2, 3], [2, 7]], ["guard", "raise"]],
    [["fighter", "enemy_mage", [5, 5]], ["mage", "enemy_fighter", [4, 6]], ["guard", "enemy_scout", [3, 8]], ["scout", "enemy_fighter", [3, 4]]],
    [["fighter", "cut enemy_scout", [2, 6]], ["guard", "revive mage", [4, 7]], ["scout", "enemy_monk", [6, 2]], ["mage", [6, 4], [3, 4]]],
    [["guard", "enemy_monk", [4, 5]], ["mage", "enemy_guard"], ["fighter", "enemy_guard", [2, 3]], ["scout", "enemy_monk", [6, 5]]],
    [["guard", "enemy_monk"], ["fighter", "cut enemy_monk", [5, 4]]],
  ] },
  { hybrid: "battlemage", level: 10, formation: [[5, 9], [3, 8], [2, 8], [2, 9]], turns: [
    [],
    [["scout", "enemy_fighter", [1, 4]], ["mage", [2, 3], [2, 6]], ["fighter", "spell enemy_fighter", [4, 6]]],
    [["mage", "enemy_monk", [3, 4]], ["fighter", "enemy_monk", [2, 3]], ["guard", "enemy_scout", [3, 7]], ["scout", "enemy_mage", [1, 1]]],
    [["scout", "enemy_monk", [4, 3]], ["guard", "revive mage", [3, 5]], ["fighter", "spell enemy_monk", [0, 3]]],
    [["mage", [2, 3], [4, 5]], ["guard", "enemy_scout", [1, 4]], ["scout", "enemy_scout", [2, 5]]],
  ] },
  { hybrid: "trickster", level: 10, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [2, 3], [2, 7]], ["guard", "raise"], ["scout", "ice enemy_mage", [5, 4]]],
    [["fighter", "cut enemy_fighter", [4, 5]], ["scout", "enemy_fighter"], ["mage", "enemy_fighter", [2, 4]], ["guard", "enemy_scout", [2, 7]]],
    [["guard", "revive mage", [2, 5]], ["fighter", "enemy_scout", [3, 3]], ["mage", "enemy_scout", [4, 5]], ["scout", "ice enemy_monk", [7, 3]]],
    [["mage", [6, 4], [4, 6]], ["guard", "fortify"], ["fighter", "cut enemy_guard", [6, 4]], ["scout", "enemy_guard", [7, 5]]],
    [["scout", "ice enemy_monk", [8, 3]], ["fighter", "enemy_monk", [8, 5]]],
    [["mage", "enemy_monk", [4, 5]], ["fighter", "enemy_monk", [6, 4]]],
  ] },
  { hybrid: "sage", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [],
    [["guard", "fortify"], ["mage", "dispel enemy_scout", [4, 7]], ["scout", "enemy_scout", [4, 4]]],
    [["mage", [4, 2], [4, 6]], ["fighter", "cut enemy_scout", [5, 8]], ["scout", "enemy_mage", [4, 2]], ["guard", "enemy_scout", [3, 8]]],
    [["scout", "enemy_mage", [5, 4]], ["guard", "revive mage", [4, 7]], ["fighter", "enemy_scout", [7, 8]], ["mage", "enemy_fighter", [6, 5]]],
    [["fighter", "cut enemy_fighter", [5, 6]], ["mage", [7, 2], [7, 5]]],
    [["fighter", "revive scout", [5, 3]], ["guard", "fortify"], ["scout", "enemy_guard", [7, 3]], ["mage", "enemy_guard"]],
    [["mage", "enemy_monk", [7, 6]], ["scout", "enemy_monk", [5, 5]], ["guard", "enemy_monk", [6, 6]], ["fighter", "cut enemy_monk", [7, 5]]],
    [["mage", [6, 4], [7, 3]], ["scout", "enemy_monk", [6, 4]]],
  ] },
  { hybrid: "summoner", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["mage", "summon 4 8"], ["fire", "wait"]],
    [["guard", "fortify"], ["mage", [5, 3], [4, 6]], ["fire", "wait"], ["scout", "hide"]],
    [["guard", "enemy_scout", [4, 8]], ["scout", "enemy_mage", [3, 4]], ["fighter", "cut enemy_scout", [5, 7]], ["mage", "enemy_scout", [2, 7]]],
    [["fighter", "revive mage", [2, 8]], ["scout", "enemy_fighter", [2, 5]], ["mage", [3, 6], [3, 9]], ["guard", "enemy_fighter", [2, 7]]],
    [["fighter", "cut enemy_fighter"], ["mage", "enemy_guard", [2, 9]], ["guard", "enemy_guard", [3, 9]], ["scout", "enemy_monk", [2, 3]]],
    [["scout", "enemy_monk", [1, 5]], ["mage", "enemy_guard", [4, 8]], ["guard", "enemy_guard", [4, 7]], ["fighter", "enemy_guard", [3, 6]]],
    [["fighter", "cut enemy_monk", [1, 8]], ["mage", [2, 7]], ["scout", "enemy_monk", [2, 9]]],
  ] },
  { hybrid: "summoner", level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["mage", "summon ice 4 8"], ["ice", "wait"], ["scout", "hide"]],
    [["mage", [5, 4], [4, 7]], ["ice", "spike 4 5", [4, 6]], ["guard", "fortify"]],
    [["scout", "enemy_mage", [3, 5]], ["fighter", "cut enemy_scout", [6, 6]], ["mage", "enemy_scout", [6, 7]]],
    [["scout", "enemy_fighter", [4, 7]], ["guard", "enemy_fighter", [5, 8]], ["fighter", "enemy_guard", [7, 4]], ["mage", "enemy_guard", [6, 6]]],
    [["fighter", "revive mage", [7, 6]], ["mage", [6, 4], [6, 7]], ["guard", "revive scout", [3, 7]], ["scout", "enemy_monk", [4, 5]]],
    [["mage", "enemy_monk", [4, 8]], ["scout", "enemy_monk", [4, 7]], ["fighter", "cut enemy_monk", [5, 6]]],
  ] },
  { hybrid: "knight", level: 20, formation: [[4, 8], [5, 9], [6, 8], [5, 8]], turns: [
    [["mage", [5, 1], [5, 5]], ["guard", "fortify"], ["scout", "hide"]],
    [["mage", "enemy_mage", [6, 4]], ["scout", "enemy_scout", [5, 5]], ["fighter", "shieldbreaker enemy_scout", [4, 4]], ["guard", "raise"]],
    [["mage", [5, 3]], ["fighter", "enemy_fighter"], ["scout", "enemy_fighter", [4, 2]]],
    [["scout", "enemy_monk", [6, 2]], ["guard", "enemy_guard", [5, 6]], ["mage", "enemy_guard", [7, 5]]],
    [["guard", "revive fighter", [4, 5]], ["fighter", "revive mage", [7, 4]], ["scout", "enemy_monk", [6, 4]], ["mage", "enemy_guard", [7, 6]]],
    [["guard", "enemy_guard", [6, 5]], ["mage", [8, 5], [5, 6]], ["scout", "enemy_monk", [9, 4]], ["fighter", "shieldbreaker enemy_monk", [8, 5]]],
  ] },
  { hybrid: "sentinel", level: 20, formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "confront"]],
    [["mage", [4, 3], [4, 7]], ["guard", "confront"], ["fighter", "cut enemy_mage", [5, 4]]],
    [["guard", "revive mage", [3, 7]], ["mage", "enemy_scout", [5, 8]], ["scout", "enemy_scout", [4, 9]], ["fighter", "enemy_scout", [4, 7]]],
    [["guard", "pin enemy_guard", [4, 5]], ["scout", "enemy_monk", [7, 7]], ["fighter", "cut enemy_monk", [6, 8]], ["mage", [5, 6], [4, 9]]],
    [["fighter", "revive mage", [4, 8]], ["mage", "enemy_guard", [5, 7]], ["guard", "enemy_monk", [6, 6]], ["scout", "enemy_fighter", [6, 9]]],
    [["guard", "enemy_monk", [6, 8]], ["fighter", "cut enemy_monk"], ["mage", "enemy_monk", [4, 7]], ["scout", "enemy_monk", [5, 7]]],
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
  if (typeof target !== "string") {
    next = castArea(state, id, id === "fighter" ? "sweep" : "flame_cross", { column: target[0], row: target[1] });
  } else if (target.startsWith("judgment_strike ") || target.startsWith("mend ")) {
    const [skill, victim] = target.split(" ");
    const caster = state.units.find(u => u.id === id)!;
    const patient = state.units.find(u => u.id === victim)!;
    next = useSkill(state, skill, victim);
    if (skill === "mend") {
      expect(next.units.find(u => u.id === victim)!.hp).toBeGreaterThan(patient.hp);
    } else {
      if (!state.log.some(e => e.type === "attack" && e.skill === "Judgment Strike")) {
        expect(caster.judgment).toBeGreaterThan(0);
      }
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

test.each(routes)("winning route %# at $level $hybrid (Monk instead of Mage: $monk) $enemies", ({ level, formation, turns, monk, enemies, hybrid }) => {
  const team = monk ? [...party.slice(0, 3), "unit_monk"] : party;
  const enemy = enemyFor(base, level);
  if (enemies) enemy.chosen = enemies;
  // Keep the original plays, issuing both salts to the unit(s) that revive.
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
  let state = startBattle(initial, placing)!;
  expect(state).toMatchObject({ phase: "ally", rules: { second_hit: true, defeat_rule: "downed" } });
  for (const [i, actions] of turns.entries()) {
    if (i) state = nextTurn(state);
    expect(state.outcome).toBeNull();
    for (const action of actions) state = act(state, action);
  }
  expect(state).toMatchObject({ turn: turns.length, outcome: "victory" });
  if (level === 1) expect(state.units.flatMap(u => u.slots ?? []).filter(Boolean)).toEqual([]);
});

const paladins: { origin: string; formation: Square[]; turns: Action[][] }[] = [
  { origin: "unit_guard", formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["scout", "hide"], ["guard", "aegis guard"]],
    [["mage", [4, 3], [4, 7]], ["guard", "raise"], ["fighter", "cut enemy_mage", [5, 4]]],
    [["guard", "salts + devotion", [3, 7]], ["mage", "enemy_scout", [5, 8]], ["fighter", "enemy_scout", [4, 7]], ["scout", "enemy_scout", [4, 9]]],
    [["mage", [5, 6], [6, 9]], ["guard", "judgment_strike enemy_guard", [3, 6]], ["fighter", "cut enemy_fighter", [5, 8]], ["scout", "enemy_fighter", [4, 7]]],
    [["fighter", "revive mage", [5, 9]], ["mage", "enemy_monk"], ["scout", "enemy_monk", [6, 7]], ["guard", "aegis guard"]],
    [["mage", [4, 8], [7, 7]], ["scout", "enemy_monk", [5, 7]], ["fighter", "cut enemy_monk"], ["guard", "judgment_strike enemy_monk", [4, 8]]],
  ] },
  { origin: "unit_acolyte", formation: [[6, 8], [2, 9], [5, 8], [4, 8]], turns: [
    [["mage", [5, 1], [5, 5]]],
    [["fighter", "enemy_monk", [6, 4]], ["unit_acolyte", "mend mage", [5, 6]], ["scout", "enemy_fighter", [2, 5]], ["mage", "enemy_mage", [4, 4]]],
    [["fighter", "revive mage", [4, 5]], ["mage", [3, 4], [4, 6]], ["scout", "enemy_fighter", [2, 3]], ["unit_acolyte", "judgment_strike enemy_scout", [3, 6]]],
    [["fighter", "cut enemy_monk", [5, 5]], ["unit_acolyte", "mend mage"], ["mage", "enemy_guard", [4, 4]], ["scout", "enemy_monk", [4, 6]]],
    [["scout", "enemy_monk", [6, 6]], ["fighter", "enemy_monk"], ["mage", [4, 6], [6, 5]], ["unit_acolyte", "judgment_strike enemy_guard", [2, 5]]],
  ] },
];
test.each(paladins)("level 20 Judgment Strike victory with $origin", ({origin,formation,turns}) => {
  const team = ["unit_fighter",origin,"unit_scout","unit_class_mage"];
  const initial = fieldLineup(base,4,team,20,{[origin]:["defense","resistance"]},
    [team[0],origin+":paladin",team[2],team[3]],{},enemyFor(base,20));
  let placing = openFormation(initial);
  formation.forEach(([column,row],i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing,unit),{column,row});
  });
  let state = startBattle(initial,placing)!;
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

test.each([[1,5],[5,5],[10,4],[20,4],[30,4],[40,4]])("idle loss at level %i", (level, turn) => {
  let state = fieldLineup(base, 4, party, level, {}, promoted, {}, enemyFor(base, level));
  for (let i = 0; i < 20 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn });
  const hashes: Record<number, string> = {
    1: "d4b8f7814cc4bc19a34e4d324894e75cf3738fc16d78045c64ab6bcdb4c16b3b",
    5: "977b3058b5a631a3abc0d771ff205f7da56a5547aa7efefe90655b31fdc5d29a",
    10: "3976f617e68b774187807af155cf007ddbb513cc7af462fa794f3663f75e82b0",
    20: "d84c3982e67a70776df28b55e8bf8b3b236e2ccf6d6a691374a99de061e03bd1",
    30: "236a6d08c45a7d08bd4339d2e470cb14e280146df8bd7053d1956ab84eb0d261",
    40: "38632ecef8d592c97122fdc5626d9cd8858eef3e0aa1ba28adfdcd3463483d81",
  };
  expect(createHash("sha256").update(JSON.stringify(state.log)).digest("hex")).toBe(hashes[level]);
});

test.each(routes.filter(r => r.enemies))("idle against $enemies", ({ enemies, idle }) => {
  const enemy = { ...enemyFor(base, 10), chosen: enemies! };
  let state = fieldLineup(base, 4, party, 10, {}, promoted, {}, enemy);
  for (let i = 0; i < 30 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn: idle });
});
