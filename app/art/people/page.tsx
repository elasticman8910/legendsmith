"use client";

// A test page, not part of the game: it shows people built from the layer pack so the look can be checked on a phone.
import { useEffect, useRef, useState } from "react";
import { person } from "../../../src/art/people";
import { expressions, type Expression, type PersonLook } from "../../../src/art/peopleLook";

const cast: PersonLook[] = [
  { sex: "m", hair: 9, face: 3, hairColour: "c3", eyes: "i2", skin: "s1", cls: "fighter", frame: "wide", colour: [58, 88, 150] },
  { sex: "f", hair: 12, face: 3, hairColour: "c5", eyes: "i3", skin: "s1", cls: "scout", height: "small" },
  { sex: "m", hair: 6, face: 12, hairColour: "c1", eyes: "i1", skin: "s4", cls: "guard", height: "tall", colour: [58, 88, 150] },
  { sex: "f", hair: 5, face: 8, hairColour: "c2", eyes: "i1", skin: "s2", cls: "mage" },
  { sex: "f", hair: 2, face: 6, hairColour: "c7", eyes: "i1", skin: "s5", cls: "acolyte" },
  { sex: "m", hair: 4, face: 11, hairColour: "c4", eyes: "i2", skin: "s3", cls: "monk" },
];

const shownWidth = 170; // points on the page for one figure
const shownHeight = 300;

function Figure({ look }: { look: PersonLook }) {
  const target = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    person(look).then(made => {
      const canvas = target.current;
      if (!live || !canvas) return;
      const scale = 2; // sharp on a phone
      canvas.width = shownWidth * scale;
      canvas.height = shownHeight * scale;
      const size = (110 * scale) / made.skull; // every head the same width on the page
      const context = canvas.getContext("2d")!;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingQuality = "high";
      const left = canvas.width / 2 - made.centre * size;
      const topEdge = 40 * scale - made.top * size;
      context.drawImage(made.canvas, left, topEdge, made.canvas.width * size, made.canvas.height * size);
    }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [look]);
  if (failed) return <p style={{ width: shownWidth }}>Could not load this person.</p>;
  return <canvas ref={target} style={{ width: shownWidth, height: shownHeight }} aria-label={look.cls} />;
}

export default function PeopleTest() {
  const [expression, setExpression] = useState<Expression>("neutral");
  return (
    <main style={{ padding: 12, background: "#c8cacc", minHeight: "100vh", color: "#14181e" }}>
      <link rel="icon" href="data:," />
      <h1 style={{ fontSize: 20 }}>People (test)</h1>
      <p style={{ fontSize: 14 }}>Built in your browser from layers. Not part of the game yet.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "10px 0" }}>
        {expressions.map(name => (
          <button key={name} onClick={() => setExpression(name)} aria-pressed={name === expression}
            style={{ padding: "8px 10px", fontWeight: name === expression ? 700 : 400 }}>
            {name}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "center" }}>
        {cast.map(look => <Figure key={look.cls} look={{ ...look, expression }} />)}
      </div>
    </main>
  );
}
