import { notices } from "../questCatalog";
import { QuestProvider } from "../../../components/camp/QuestPool";
import Link from "next/link";
import { StorySession } from "../../../components/StorySession";
import { prepareStoryScreen, browserStory } from "../../../src/story/storyBattle";
import { stories } from "../../../src/story/catalog";
import "../story.css";

export function generateStaticParams() {
  return stories.map(({ id }) => ({ id }));
}

export default async function StoryLayout({ params, children }: {
  params: Promise<{ id: string }>;
  children: React.ReactNode;
}) {
  const { id } = await params;
  const story = stories.find(item => item.id === id);
  if (!story) {
    return (
      <main className="picker">
        <h1>Story not found</h1>
        <Link href="/story">Stories</Link>
      </main>
    );
  }
  const battles = story.scenes.flatMap(({ id, next }) => {
    if (next.type !== "battle") return [];
    return [{ id, ...prepareStoryScreen(story, next) }];
  });
  return <QuestProvider pool={notices}><StorySession key={id} story={browserStory(story, battles)} battles={battles}>{children}</StorySession></QuestProvider>;
}
