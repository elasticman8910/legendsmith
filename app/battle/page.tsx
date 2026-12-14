"use client";

import dynamic from "next/dynamic";

const BattleGrid = dynamic(() => import("../../components/BattleGrid"), {
  ssr: false,
});

export default function BattleTest() {
  return <main><BattleGrid /></main>;
}
