import Link from "next/link";
import type { travelHint } from "../../src/story/trips";
import { useStory } from "../StorySession";

export default function StoryWaits({ trip }: { trip: NonNullable<ReturnType<typeof travelHint>> }) {
  const { story, progress } = useStory();
  return <section className="fight" aria-label="The story waits">
    <div className="kicker">★ {progress.after ? "The story continues at" : "The story waits at"}</div>
    <h2>{trip.place}</h2>
    <div style={{ marginBottom: 12 }}>{trip.description}</div>
    <div className="actions"><Link style={{ flex: 1 }} className="primary" href={`/story/${story.id}/camp?tab=map`}>Open the map</Link></div>
  </section>;
}
