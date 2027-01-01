import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import text from "../../data/travel.json";
import { daysBetween, placesSchema } from "../../src/story/places";
import { memberName } from "../../src/story/lineupBattle";
import type { Story } from "../../src/story/schema";
import { remedy, treat } from "../../src/story/telling";
import { travel } from "../../src/story/trips";
import { useStory } from "../StorySession";
import ScenePicture from "../ScenePicture";
import { Confirm, Warnings } from "./Recovery";

export type Site = NonNullable<Story["places"]>[number];
export const duration = (days: number) => days + (days === 1 ? " day" : " days");
const lines = z.record(placesSchema.element.shape.kind,
  z.array(z.string().trim().min(1)).nonempty()).parse(text);

export function askTravel(id: string) {
  const url = new URL(location.href);
  url.searchParams.set("travel", id);
  history.pushState({ tripSheet: true }, "", url);
}

export function TravelSheet({ to, badge, arrive }: {
  to: Site; badge: (id: string) => React.ReactNode; arrive: () => void;
}) {
  const { progress, story, update } = useStory();
  const days = daysBetween(story, progress.place!, to.id)!;
  const arrival = progress.day + days;
  const going = useRef(false);
  function back() {
    if (going.current) return arrive();
    if (history.state?.tripSheet) return history.back();
    const url = new URL(location.href);
    url.searchParams.delete("travel");
    history.replaceState(null, "", url);
  }
  return <Confirm title={<>Travel to {to.name}?<small>{duration(days)}</small></>}
    cancel="Stay here" action="Travel" back={back} accept={() => {
      going.current = true;
      update(travel(story, progress, to.id, new Date().toISOString()));
    }}>
    <p>You arrive on day {arrival}.</p>
    <Warnings days={days} />
    {progress.resting.map(({ character, fate, left, behind }) => {
      const member = progress.party.find(m => m.character === character)!;
      const name = memberName(story, member);
      const item = remedy(progress, character);
      return <div className="last-day traveller" key={character}>
        {badge(character)}
        <span><b>{name} is {behind ? "still behind" : fate === "wounded" ? "wounded" : "down"}</b>
          <small>Arrives on day {arrival + left}, {left === 1 ? "a day" : "two days"} after you</small></span>
        {item && <button onClick={() => update(treat(progress, character, new Date().toISOString()))}>{item.name}</button>}
      </div>;
    })}
  </Confirm>;
}

export function Road({ place, done }: { place: Site; done: () => void }) {
  const { progress } = useStory();
  // Go on sits under Travel. Let the second tap of a double tap pass.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 350);
    return () => clearTimeout(timer);
  }, []);
  const trip = progress.trips!.at(-1)!;
  const choices = lines[place.kind];
  const line = choices[(progress.quests.seed + trip.day) % choices.length];
  const walkers = progress.party.filter(m => !progress.resting.some(r => r.character === m.character));
  return <main className="camp road-trip">
    <ScenePicture id="kind_road" />
    <div><strong>Day {trip.day} to {progress.day}</strong><h1>The road to {place.name}</h1></div>
    <svg className="walkers" viewBox="0 0 150 130" aria-hidden="true">
      {walkers.map((m,i) => {
        const row = Math.floor(i / 3);
        const x = 75 + [0,-24,24][i % 3] + row * 5;
        return <g key={m.character} transform={`translate(${x} ${30 + row*16 + (i%3 ? -10 : 0)}) scale(${1+row*.09})`}>
          <circle cy="-5" r="6"/><path d="M-7 2Q0-2 7 2L11 27H-11Z"/>
          <path d="M-4 24l-2 11m10-11 2 11" stroke="currentColor" strokeWidth="4"/>
          {i%3===0 && <path d="M12-5L10 36" stroke="currentColor" strokeWidth="2"/>}
        </g>;
      })}
    </svg>
    <p>{line}</p>
    <button className="gold" disabled={!ready} onClick={done}>Go on</button>
  </main>;
}
