const paths = {
  pin: "M8 3h8l-1 6 4 5H5l4-5z M12 14v7",
  notes: "M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z M5 17a3 3 0 013-3h11M9 8h6M9 11h4",
  plus: "M12 5v14M5 12h14",
  lock: "M5 11h14v10H5z M8 11V8a4 4 0 018 0v3",
  check: "M5 12.5l4.5 4.5L19 7",
  pen: "M4 20l1-5L16 4l4 4L9 19z M13.5 6.5l4 4",
  back: "M15 5l-7 7 7 7",
};

export default function NoteIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={name === "pin" ? "var(--pinfill, none)" : "none"} aria-hidden="true"
      stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
