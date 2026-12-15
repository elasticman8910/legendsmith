import Link from "next/link";

export default function Home() {
  return (
    <main className="home">
      <h1>Legendsmith</h1>
      <p>Your Story, Your Battles</p>
      <Link className="primary" href="/story">Stories</Link>
      <Link href="/battle">Battles</Link>
    </main>
  );
}
