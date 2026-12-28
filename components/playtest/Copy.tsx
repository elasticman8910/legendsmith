import { useEffect, useState } from "react";

export default function Copy({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(0);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setManual(false);
      setCopied(Date.now());
    } catch {
      setManual(true);
    }
  }

  return <>
    <button className="test-control" onClick={copy} aria-live="polite">{copied ? "Copied" : label}</button>
    {manual && <textarea className="test-control" aria-label={label} rows={3} readOnly
      value={text} onFocus={event => event.target.select()} />}
  </>;
}
