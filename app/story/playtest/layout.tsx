import { notices } from "../questCatalog";
import { QuestProvider } from "../../../components/camp/QuestPool";
import Link from "next/link";
import PlaytestSession from "../../../components/playtest/PlaytestSession";
import { TEST_TOOLS } from "../../../src/story/testTools";
import "../story.css";

export default function Layout({ children }: { children: React.ReactNode }) {
  if (!TEST_TOOLS) {
    return <main className="picker"><h1>Story not found</h1><Link href="/story">Stories</Link></main>;
  }
  return <QuestProvider pool={notices}><PlaytestSession>{children}</PlaytestSession></QuestProvider>;
}
