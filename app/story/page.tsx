import { storyCard } from "../../src/story/storyBattle";
import Link from "next/link";
import { Icon } from "../../components/BattleIcon";
import StoryList from "../../components/StoryList";
import { stories } from "../../src/story/catalog";
import "./story.css";

export default function StoriesPage() {
  return (
    <main className="picker">
      <header>
        <Link href="/"><Icon name="back" />Home</Link>
        <h1>Stories</h1>
      </header>
      <StoryList stories={stories.map(storyCard)} />
    </main>
  );
}
