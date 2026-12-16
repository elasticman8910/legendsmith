import { useEffect, useRef, useState } from "react";
import { displayedPosition, pinDisplayed, pinLimit, sameLine, unpin } from "../src/story/pins";
import NoteIcon from "./notes/NoteIcon";
import { useStory } from "./StorySession";

export default function LinePin() {
  const { story, progress, update } = useStory();
  const at = displayedPosition(story, progress)!;
  const pinned = progress.pins.some(p => sameLine(p, at));
  const previous = useRef(progress.pins);
  const [notice, setNotice] = useState<{ text: string }>();

  useEffect(() => {
    if (pinned && progress.pins.length > previous.current.length) {
      setNotice({ text: "Remembered" });
    } else {
      setNotice(undefined);
    }
    previous.current = progress.pins;
  }, [progress.pins, pinned, at.scene_id, at.line_index]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function toggle() {
    if (!pinned && progress.pins.length >= pinLimit) {
      setNotice({ text: `${pinLimit} lines remembered. Unpin one in Notes.` });
      return;
    }
    const next = pinned ? unpin(progress, at) : pinDisplayed(story, progress, false);
    update({ ...next, updated_at: new Date().toISOString() });
  }

  return (
    <>
      <button className="pin" aria-label="Remember this line" aria-pressed={pinned} onClick={toggle}>
        <i><NoteIcon name="pin" /></i>
      </button>
      <span className="pinned" role="status">{notice?.text}</span>
    </>
  );
}
