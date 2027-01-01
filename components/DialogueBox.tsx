import "./DialogueBox.css";

type Props = {
  storyId: string;
  line: { speaker: string | null; speakerName?: string; expression?: string; text: string };
  more: boolean;
  onNext?: () => void;
};

export default function DialogueBox({ line, more, onNext }: Props) {
  return <button className="dialogue" disabled={!onNext} onClick={onNext}>
    {line.speaker ? <><strong>{line.speakerName}</strong>{line.text}</> : <em>{line.text}</em>}
    {more && onNext && <span className="more" aria-hidden="true">Tap to go on</span>}
  </button>;
}
