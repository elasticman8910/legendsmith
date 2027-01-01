import { useState } from "react";
import { readMotion } from "../src/story/storage";
import "./ScenePicture.css";

// The reader keys this by picture ID, so adjacent scenes can share one loaded image.
export default function ScenePicture({ id, fallback }: { id: string; fallback?: string }) {
  const [format, setFormat] = useState<"webp" | "svg" | null>("webp");
  const [display, setDisplay] = useState<"fade" | "still">();
  if (!format) return fallback && fallback !== id ? <ScenePicture id={fallback} /> : null;

  return <div className="scene-picture" hidden={!display} aria-hidden="true" data-motion={display}>
    <img alt="" src={`/art/places/${id}.${format}`}
      onLoad={() => setDisplay(readMotion() === "off" ? "still" : "fade")}
      onError={() => setFormat(format === "webp" ? "svg" : null)} />
  </div>;
}
