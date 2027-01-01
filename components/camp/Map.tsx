import { useContext, useLayoutEffect, useRef, useState } from "react";
import { daysBetween, neighbours } from "../../src/story/places";
import { currentScene } from "../../src/story/reader";
import { onMap } from "../../src/story/trips";
import { useStory } from "../StorySession";
import { QuestPool } from "./QuestPool";
import { Kind } from "./Quests";
import { askTravel, duration, type Site } from "./Travel";

const sign = {
  board: "M4 3h16v18H4zM8 7h8m-8 5h8m-8 5h6",
  town: "M2 11l10-9 10 9M5 9v12h14V9M10 21v-7h4v7",
  woods: "M12 2l-6 9h3l-6 7h18l-6-7h3zM12 18v4",
  river: "M2 8q5-5 10 0t10 0M2 14q5-5 10 0t10 0M2 20q5-5 10 0t10 0",
  hills: "M1 18Q7 2 13 14M9 18Q17 0 23 18M2 21h20",
  mine: "M2 20 9 6l4 8 3-10 6 16z",
  road: "M3 21C21 13 1 9 12 2M20 21C22 13 10 8 16 2",
  farmland: "M12 22V5m0 8Q4 11 5 5q6 0 7 8m0 5q8-1 7-8-6 0-7 8m0-10q-4-4 0-7 4 4 0 7",
  star: "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  party: "M8 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8M1 21q1-15 14 0M15 4a4 4 0 0 1 0 7m2 3q5 0 5 7",
};
export function Sign({ name }: { name: keyof typeof sign }) {
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={sign[name]} /></svg>;
}

export function Landscape({ kind }: { kind: Site["kind"] }) {
  return <svg aria-hidden="true" className={"terrain " + kind} viewBox="0 0 100 52">
    {kind === "hills" && <g stroke="#77502c" strokeWidth="1.3">
      <path fill="#b89155" d="M1 42Q18 3 37 24Q55 -6 73 29Q87 16 99 42"/>
      <path fill="#d5b77a" d="M18 47Q36 14 55 37Q72 9 93 47"/>
      <path fill="none" d="M48 15l-4 7m10-8-5 9m-9 11-6 10m39-15-6 10m11-9-4 7"/>
    </g>}
    {kind === "mine" && <g fill="#b09060" stroke="#684424"><path d="M4 49 23 18 43 49M30 47 58 4 85 48M68 49 83 23 98 49" />
      <path fill="#efdaaa" stroke="none" d="M31 46 58 6 51 24 57 21 44 40ZM6 48 23 20 17 40Z"/></g>}
    {kind === "woods" && <g fill="#496638">{[2,32,66,14,46,80].map((x,i) =>
      <path key={x} transform={`translate(${x} ${(i*13)%30})`} d="M8 0 1 12h3L0 19h7v3h2v-3h7l-4-7h3Z"/>)}</g>}
    {kind === "road" && <path fill="none" stroke="#ad7843" strokeWidth="3" d="M-5 33Q14 8 49 23T104 12"/>}
    {kind === "river" && <path fill="none" stroke="#4c889b" strokeWidth="8" d="M-8 14Q16 7 40 26T104 29"/>}
    {kind === "town" && <g fill="#b08357" stroke="#7d502c">{[0,22,49,74].map((x,i) =>
      <path key={x} transform={`translate(${x} ${(i*17)%21})`} d="M0 14 11 1 22 14H0M3 14v12h16V14m-9 12v-7h3v7"/>)}</g>}
    {kind === "farmland" && <g stroke="#987339" strokeWidth="2">{[0,18,36,54].map(x =>
      <path key={x} transform={`translate(${x} 0)`} d="m0 37 22-20m-16 25 22-20m-15 24 22-20"/>)}</g>}
  </svg>;
}

export default function MapTab({ look }: { look: () => void }) {
  const { story, progress: save } = useStory();
  const pool = useContext(QuestPool);
  const scene = currentScene(story, save);
  const [id, choose] = useState(scene.at);
  const frame = useRef<HTMLDivElement>(null);
  const known = (id: string) => onMap(story, save, id);
  const visible = save.map!.filter(p => known(p.id) || neighbours(story,p.id).some(n => known(n.id)));
  const rows = [...new Set(visible.map(p => p.row))].sort((a,b) => a-b);
  const sites = visible.map(({id, column, row}) => {
    const place = story.places!.find(p => p.id === id)!;
    const quests = save.quests.board.filter(o => o.at === id);
    const last = quests.some(o => o.days === 1 && o.quest !== save.quests.pinned);
    const count = quests.length + (quests.length === 1 ? " quest" : " quests");
    const here = save.place === id;
    const waits = scene.at === id;
    const state = here ? "You are here" : waits ? "The story waits here"
      : quests.length ? count + (last ? " · last day" : "") : "";
    const day = daysBetween(story,save.place!,id)!;
    const x = 50 + column*33 + row*7 % 2;
    const y = 100*(rows.indexOf(row)+.5+column*.022)/rows.length;
    return { id, x, y, place, here, waits, quests, state, day, count };
  });
  useLayoutEffect(() => {
    const pane = frame.current!;
    const pin = pane.querySelector<HTMLElement>(".here")!;
    const paper = pane.querySelector<HTMLElement>(".parchment")!;
    // Size rows to the actual wrapped labels, including after a phone rotation.
    function fit() {
      const captions = Array.from(paper.querySelectorAll<HTMLElement>(".caption"));
      const height = Math.max(42, ...captions.map(c => c.offsetHeight));
      paper.style.minHeight = rows.length * (height + 62) + "px";
      paper.style.setProperty("--lift", -height / 2 + "px");
      pane.scrollTop = pin.offsetTop - (pane.clientHeight - pin.clientHeight) / 2;
    }
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(pane);
    return () => resize.disconnect();
  }, [save, rows.length]);

  const selected = sites.find(s => s.id === id) ?? sites.find(s => s.here)!;
  const { place, here, waits, quests, day, count } = selected;
  return <>
    <div className="map-frame" ref={frame}>
      <div className="parchment">
        {rows.map((row, i) => [-1, 0, 1].map(column => {
          if (save.map!.some(p => p.column === column && p.row === row)) return null;
          const pattern = Math.abs(row * 7 + column * 3 + story.id.length);
          const left = 50 + column * 33 + (pattern % 5) - 2;
          const top = 100 * (i + (pattern % 3 + 2) / 6) / rows.length;
          return <span key={row + "/" + column} className="map-scenery" style={{ left: left+"%", top: top+"%" }}>
            <Landscape kind={pattern % 2 ? "woods" : "hills"} />
          </span>;
        }))}
        <svg className="roads" aria-hidden="true" width="100%" height="100%">
          {sites.map((a,i) => sites.slice(i+1).map(b =>
            (known(a.id) || known(b.id)) && neighbours(story,a.id).includes(b.place)
              ? <line key={a.id + "/" + b.id} x1={a.x+"%"} x2={b.x+"%"} y1={a.y+"%"} y2={b.y+"%"} /> : null))}
        </svg>
        {sites.map(({ id, x, y, place, here, waits, state, quests, day }) => {
          const hidden = !known(id);
          const quest = pool.find(q => q.id === quests[0]?.quest);
          const color = hidden ? "unknown" : here ? "here" : waits ? "waiting" : quest ? "errand" : "land";
          const also = here && waits;
          const name = hidden ? "Unknown place" : place.name;
          return <button key={id} className={"map-pin " + color} aria-pressed={selected.id === id}
            aria-label={[name, state || (hidden ? "?" : place.kind), also && "The story waits here", duration(day)].filter(Boolean).join(", ")}
            onClick={() => choose(id)} style={{ left: x+"%", top: y+"%" }}>
            {!hidden && <Landscape kind={place.kind} />}
            <span className="seal">{hidden ? "?" : here ? <Sign name="party" /> : waits ? <Sign name="star" />
              : quest ? <Kind q={quest} iconOnly /> : <Sign name={place.kind} />}</span>
            {!hidden && <span className="caption"><b>{name}</b>{state && <span>{state}</span>}{also && <span>The story waits here</span>}</span>}
          </button>;
        })}
      </div>
    </div>
    <section className="destination">
      {known(place.id) ? <>
        <h2>{place.name}<small>{here ? "You are here" : duration(day)}</small></h2>
        <p>{waits ? "The story continues here." : quests.length ? count + " here." : place.kind[0].toUpperCase()+place.kind.slice(1)}</p>
        <button className="gold" onClick={() => here ? look() : askTravel(place.id)}>{here ? "Look around" : "Travel there"}</button>
      </> : <p>Nobody has told you about this place yet.</p>}
    </section>
  </>;
}
