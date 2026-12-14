import Link from "next/link";

export default function Home() {
  return (
    <main>
      <h1>Legendsmith</h1>
      <p>Your Story, Your Battles</p>
      <Link href="/battle">Battle test</Link>
    </main>
  );
}
