import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { AreaHits } from "../components/AreaHits";
import { areaTiles, previewArea } from "../src/engine/core/area";
import { endPhase, selectUnit } from "../src/engine/core/battleState";
import { previewForm, previewSummon } from "../src/engine/core/summon";
import { at, get, setup, skill } from "./lightningSetup";

const chain = "chain_lightning";
const line = skill(chain).area!;

function lab(level = 20) {
  const { s, user, foe } = setup("summoner", level);
  Object.assign(foe, at(5,4));
  const { creature, result } = previewSummon(s, "lightning", at(5))!;
  const state = selectUnit(result, creature.id);
  const cast = () => previewArea(state, creature.id, chain, at(5,4));
  return { state, body: get(state, creature.id), owner: get(state,user.id), cast };
}

test.each([[0,1],[0,-1],[1,0],[-1,0]])("Chain Lightning travels %i,%i in forward, left, right order", (dx,dy) => {
  const { state, body } = lab();
  const tile = (i: number, side=0) => at(5+i*dx+side*dy,5+i*dy-side*dx);
  const squares = [tile(1), tile(1,1), tile(1,-1), tile(2), tile(2,-1), tile(3), tile(4)];
  const targets = state.units.slice(0,5).reverse();
  targets.forEach((u,i)=>Object.assign(u,squares[i]));
  Object.assign(get(state,"enemy_guard"),tile(1,2));
  Object.assign(get(state,"enemy_scout"),tile(3,1));
  const preview = previewArea(state,body.id,chain,tile(1))!;
  expect(preview.result.log.find(e => e.type === "cast")?.tiles).toEqual(squares);
  expect(preview.hits.map(h=>h.hit.id)).toEqual(targets.map(u=>u.id));
  expect(preview.friendly).toBe(true);
  for (const h of preview.hits) {
    const magic = get(state,"mage").stats.magic;
    const amount = Math.round(.75 * Math.max(magic-h.hit.stats.resistance,Math.ceil(magic/4)));
    expect(h.damage).toBe(amount);
    expect(get(preview.result,h.hit.id)).toMatchObject({hp:h.hit.hp-amount,dazzled:1});
  }
  const html = renderToStaticMarkup(<AreaHits preview={preview}/>);
  expect(html).toContain("(yours)");
  expect(html).toContain("Summoner");
});

test("empty main squares never branch, and the edge clips the line", () => {
  const { state, body, cast } = lab();
  Object.assign(get(state,"enemy_fighter"),at(6,4));
  expect(cast()!.hits).toEqual([]);
  Object.assign(body,at(5,1));
  expect(areaTiles(at(5,0),line,body,undefined,state.units)).toEqual([at(5,0)]);
});

test("Dazzled shortens the line but keeps both neighbours of its first victim", () => {
  const { state, body, cast } = lab();
  body.dazzled = 1;
  Object.assign(get(state,"guard"),at(4,4));
  Object.assign(get(state,"enemy_guard"),at(6,4));
  Object.assign(get(state,"enemy_mage"),at(5,3));
  expect(cast()!.hits.map(h=>h.hit.id)).toEqual(["enemy_fighter","guard","enemy_guard"]);
});

test("Conduct from each spoke reaches its next neighbour before the second line victim", () => {
  const { state, cast } = lab();
  get(state,"enemy_fighter").chill=2;
  Object.assign(get(state,"enemy_guard"),at(4,4));
  Object.assign(get(state,"enemy_mage"),at(5,3));
  Object.assign(get(state,"enemy_scout"),at(4,3));
  const { hits, result } = cast()!;
  expect(hits.map(h=>h.hit.id)).toEqual(["enemy_fighter","enemy_guard","enemy_mage","enemy_scout"]);
  expect(hits[1].conduct).toContainEqual(expect.objectContaining({targetId:"enemy_scout",amount:1}));
  expect(hits[2].conduct?.some(g=>g.targetId==="enemy_scout")).toBeFalsy();
  expect(get(result,"enemy_scout").chill).toBe(1);
});

test("level 19 adds Chain Lightning beside Arc, costs 20% and requires HP left over", () => {
  expect(lab(18).body.skills.map(s=>s.id)).toEqual(["arc"]);
  const { body, owner, cast } = lab(19);
  expect(body.skills.map(s=>s.id)).toEqual(["arc",chain]);
  const cost = Math.round(owner.maxHp*.2);
  owner.hp=cost;
  expect(cast()).toBeNull();
  owner.hp++;
  const result=cast()!.result;
  expect(get(result,owner.id).hp).toBe(1);
  expect(get(result,body.id).cooldowns).not.toHaveProperty(chain);
  expect(previewArea(result,body.id,"arc",at(5,4))).toBeNull();
});

test("Lightning form pays for its own Chain Lightning", () => {
  const { s, user, foe }=setup("summoner",19);
  user.hp=Math.round(user.maxHp*.5);
  const form=previewForm(s,"lightning")!.result;
  const next=selectUnit(endPhase(endPhase(form)),user.id);
  const owner=get(next,user.id);
  const cast=previewArea(next,user.id,chain,foe)!;
  expect(get(cast.result,owner.id).hp).toBe(owner.hp-Math.round(owner.maxHp*.2));
  expect(get(cast.result,foe.id).dazzled).toBe(1);
});
