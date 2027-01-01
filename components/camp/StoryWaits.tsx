import Link from "next/link";
import { daysBetween } from "../../src/story/places";
import { useStory } from "../StorySession";

export default function StoryWaits({ at }: { at: string }) {
  const { story, progress } = useStory();
  const days = daysBetween(story, progress.place!, at);
  return <section className="fight" aria-label="The story waits">
    <div className="kicker">The story waits</div>
    <h2>{story.places!.find(p => p.id === at)!.name}</h2>
    <p>{days} {days === 1 ? "day" : "days"} from here</p>
    <div className="actions"><Link style={{ flex: 1 }} className="primary" href={`/story/${story.id}/camp?tab=map`}>Open the map</Link></div>
  </section>;
}
