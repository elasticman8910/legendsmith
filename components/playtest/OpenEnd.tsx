import Link from "next/link";
import { turnText } from "../../src/story/playtest";
import { useStory } from "../StorySession";
import Copy from "./Copy";

export default function OpenEnd({ ends }: { ends: string[] }) {
  const { story, progress } = useStory();
  return (
    <section className="test-panel waiting">
      <h2>Waiting for the storyteller <span className="test-tag">TEST</span></h2>
      <p>The story is written up to here. Copy your turn, paste it in the chat, then paste the reply in Test tools.</p>
      <div className="test-row">
        <Copy label="Copy my turn" text={turnText(story, progress, ends)} />
        <Link className="test-control" href="/story/playtest/tools">Test tools</Link>
      </div>
    </section>
  );
}
