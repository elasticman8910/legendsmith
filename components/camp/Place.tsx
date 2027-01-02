import Link from "next/link";
import { useStory } from "../StorySession";
import { Icon } from "../BattleIcon";
import ScenePicture from "../ScenePicture";
import { currentScene } from "../../src/story/reader";
import { sceneSpot } from "../../src/story/places";
import { Moon, RestSheet } from "./Recovery";
import { Sign } from "./Map";
import type { Site } from "./Travel";
import Quests from "./Quests";
import { useSearchParams } from "next/navigation";

export default function Place({ place, map, show }: { place: Site; map: () => void; show: (query:string) => void }) {
  const { progress: save, story } = useStory();
  const scene = currentScene(story, save);
  const count = save.quests.board.filter(o => o.at === place.id).length;
  const town = place.kind === "town";
  const canRest = save.battles.length > 0 || save.resting.length > 0;
  const rest = useSearchParams().has("rest");
  const kind = "kind_" + place.kind;
  return <main className={"camp location" + (town ? " town" : "")}>
    <div className="vista">
      <ScenePicture key={place.id} id={place.picture ?? kind} fallback={kind} />
      <button className="camp-back" onClick={map}><Icon name="back" />Map</button>
      <div><h1>{place.name}</h1>{place.kind[0].toUpperCase() + place.kind.slice(1)} · Day {save.day}</div>
    </div>
    {scene.at === place.id && <Link className="site-row" href={"/story/" + story.id} replace>
      <Sign name="star" /><span>{sceneSpot(story,scene)?.name ?? "The story"}<small>The story continues here</small></span><i>Story</i>
    </Link>}
    {place.shop && <button className="site-row" onClick={() => show("?tab=trade")}>
      <Sign name="town"/><span>Market<small>Items</small></span>
    </button>}
    {town ? <button className="site-row" onClick={() => show("?tab=quests")}>
      <Sign name="board" /><span>Notice board<small>{count ? count + (count === 1 ? " quest" : " quests") + " from here" : "Nothing new today"}</small></span>
    </button> : <Quests id={null} show={show} local />}
    {!town && !count && scene.at !== place.id && !canRest && <p>Nothing keeps you here today.</p>}
    {canRest && <>
      <button className="site-row" onClick={() => history.pushState({restSheet:true},"",location.href+"&rest")}>
        <Moon /><span>Stay the night<small>Everyone rests for a day</small></span>
      </button>
      {rest && <RestSheet back={() => history.state?.restSheet ? history.back() : history.replaceState(null,"","?place")} />}
    </>}
  </main>;
}
