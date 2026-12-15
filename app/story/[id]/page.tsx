import Link from "next/link";
import StoryReader from "../../../components/StoryReader";
import { stories } from "../../../src/story/catalog";
import "../story.css";

export function generateStaticParams() {
  return stories.map(({ id }) => ({ id }));
}

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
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
  return <StoryReader key={id} story={story} />;
}
