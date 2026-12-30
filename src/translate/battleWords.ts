// Keep names intact in state and raw summaries. Limit only inline labels.
export function label(name: string) {
  const letters = Array.from(name);
  // Wide capitals and full-width scripts need more space in a phone preview.
  const limit = /[MW]{3}|[\u3000-\u9fff]/u.test(name) ? 8 : 15;
  return letters.length > limit ? letters.slice(0, limit - 1).join("") + "…" : name;
}

export function objectName(name: string) {
  return name === "You" ? "you" : name;
}

export function shot(name: string, target: string) {
  return `${name === "You" ? "Your" : name + "'s"} shot at ${objectName(target)}`;
}

export function attackText(name: string, aimed: string, hit: string, intercepted: boolean) {
  if (intercepted) return `${shot(name, aimed)} will hit ${objectName(hit)} instead`;
  return `${name} ${name === "You" ? "attack" : "attacks"} ${objectName(aimed)}`;
}

export function attackDamageText({ immune, damage, secondDamage, iceDamage, secondIceDamage, addedDamage, secondAddedDamage }: {
  immune?: true; damage: number; secondDamage?: number; iceDamage?: number; secondIceDamage?: number; addedDamage?: number; secondAddedDamage?: number;
}) {
  if (immune) return "Immune";
  if (iceDamage || addedDamage) return (damage + (iceDamage ?? addedDamage ?? 0) + (secondDamage ?? 0) + (secondIceDamage ?? secondAddedDamage ?? 0)) + " damage";
  return secondDamage ? doubleHit(damage, secondDamage, " damage") : `${damage} damage`;
}

function doubleHit(first: number, second: number, suffix = "") {
  return `${first + second}${suffix} (${first} + ${second})`;
}

export function hitChange({ damage, secondDamage, strikes }: { damage: number; secondDamage?: number; strikes?: number[] }) {
  // A split Charged Shot already stores the sum in damage.
  if (strikes?.length === 2) return "−" + doubleHit(strikes[0], strikes[1]);
  return "−" + (secondDamage ? doubleHit(damage, secondDamage) : damage);
}

export function flightText(result: { units: { id: string; fled: boolean }[] } | undefined, id: string) {
  return result?.units.some(u => u.id === id && u.fled) ? ", will flee" : "";
}

export function lethalText(name: string, hit: string, downedRule: boolean, count: number) {
  if (hit === "You") {
    if (!downedRule) return "defeats you";
    return count === 1 ? "kills you immediately" : "knocks you down";
  }
  if (name === "You") {
    if (!downedRule) return "you defeat the target";
    return count === 1 ? "you kill the target immediately" : "you knock the target down";
  }
  if (!downedRule) return "defeats it";
  return count === 1 ? "kills immediately" : "knocks it down";
}

export function skillsTitle(name: string) {
  return name === "You" ? "Your skills" : name + "’s skills";
}

export function skillText(name: string, skill: string, target: string, self: boolean) {
  const aim = self ? (name === "You" ? "yourself" : "itself") : objectName(target);
  return `${name} ${name === "You" ? "use" : "uses"} ${skill} on ${aim}`;
}

export function mendText(name: string, skill: string, target: string) {
  return `${name} ${name === "You" ? "cast" : "casts"} ${skill} on ${objectName(target)}`;
}

export function pushText(damage: number, pushed: boolean) {
  return `${damage} damage, ${pushed ? "pushed back 1 square" : "cannot be pushed"}`;
}

export function recovery(name: string, revive: boolean) {
  if (name === "You") return revive ? "You get up" : "You heal";
  return name + (revive ? " gets up" : " heals");
}

export function deathText(name: string, story: boolean) {
  const player = name === "You";
  const sentence = player ? "You have died." : `${name} has died.`;
  return story ? sentence + ` The story cannot go on without ${player ? "you" : "them"}.` : sentence;
}

export function wasDefeated(name: string) {
  return name === "You" ? "You were defeated" : name + " was defeated";
}

export function useText(name: string, skill: string) {
  return label(name) + (name === "You" ? " use " : " uses ") + skill;
}

export function castText(name: string, skill: string, count: number, front = false) {
  const action = front ? useText(name, skill) : (name === "You" ? "You cast " : label(name) + " casts ") + skill;
  return action + ": " + (count ? count + " hit" : "Hits no one");
}

export function channelText(name: string, skill: string, followed?: string, self = false) {
  const action = name === "You" ? "You begin" : label(name) + " begins";
  const target = self ? (name === "You" ? "yourself" : "itself") : objectName(followed ?? "");
  return action + " channeling " + skill + (followed ? " on " + target : "");
}

export function silenceText(name: string, target: string, broken?: string) {
  const player = name === "You";
  return name + (player ? " silence " : " silences ") + objectName(target) +
    (broken ? (player ? " and break " : " and breaks ") + broken : "");
}
