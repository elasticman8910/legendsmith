import Link from "next/link";
import { StorySession } from "../../../components/StorySession";
import { prepareBattle } from "../../../src/translate/prepareBattle";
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
  const battles = story.scenes.flatMap(({ next }) => {
    if (next.type !== "battle") return [];
    const battle = prepareBattle(next.battle);
    if (!battle?.initialState) throw new Error(`Cannot prepare battle ${next.battle}`);
    return [{ id: next.battle, ...battle }];
  });
  return <StorySession key={id} story={story} battles={battles}>{children}</StorySession>;
}
