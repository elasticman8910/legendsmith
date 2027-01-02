import "./trade.css";

export const formatGold = new Intl.NumberFormat("en-US").format;

function Mark() {
  return <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="10" cy="10" r="8"/><path d="M10 5v10"/>
  </svg>;
}

export function Coin({ amount }: { amount: number }) {
  const text = formatGold(amount);
  return <b className="coin" aria-label={text + " gold"}><Mark/>{text}</b>;
}

export function GoldChange({ amount }: { amount?: number }) {
  if (!amount) return null;
  return <b className={amount < 0 ? "coin loss" : "coin"}><Mark/>Gold {amount < 0 ? "−" : "+"}{formatGold(Math.abs(amount))}</b>;
}
