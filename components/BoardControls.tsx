type Props = { whole: boolean; turn: (delta: number) => void; zoom: () => void };

export function BoardControls({ whole, turn, zoom }: Props) {
  return <div className="board-controls" role="group" aria-label="Board view">
    {[-1, 1].map(delta => <button type="button" key={delta}
      aria-label={delta < 0 ? "Turn left" : "Turn right"} onClick={() => turn(delta)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path transform={delta < 0 ? undefined : "translate(24) scale(-1 1)"}
          d="M3 4v6h6M4 10a8 8 0 1 1 1 7" />
      </svg>
    </button>)}
    <button type="button" aria-label={whole ? "Zoom in" : "Whole board"} onClick={zoom}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={whole ? "M9 3v6H3 M15 3v6h6 M3 15h6v6 M15 21v-6h6"
          : "M3 9V3h6 M15 3h6v6 M3 15v6h6 M15 21h6v-6"} />
      </svg>
    </button>
  </div>;
}
