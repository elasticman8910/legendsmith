import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { BattleState } from "../src/engine/core/battleState";
import type { Motion } from "../src/engine/scene/playback";
import { readSprites, saveSprites, readView, saveView, loadPad, readMotion, saveMotion, savePad } from "../src/story/storage";
import { Icon } from "./BattleIcon";
import { useReach } from "./Reach";

export function shouldConfirmLeave(storyHref: string | undefined, outcome: BattleState["outcome"] | undefined) {
  return !!storyHref && outcome === null;
}

function BattleBack({ storyHref }: { storyHref?: string }) {
  return <Link href={storyHref ?? "/battle"} replace={!!storyHref}>
    <Icon name="back" />{storyHref ? "Story" : "Battles"}
  </Link>;
}

export function useBoardView() {
  const [view, set] = useState<ReturnType<typeof readView>>("top");
  const [turn, setTurn] = useState(0);
  useEffect(() => set(readView()), []);
  return {
    diamonds: view === "diamonds", turn,
    rotate(delta: number) { setTurn(t => t + delta); },
    choose(next: ReturnType<typeof readView>) {
      if (next !== view) setTurn(0);
      set(next);
      saveView(next);
    },
  };
}

export function useBattleSettings() {
  const reach = useReach();
  const [motion, setMotion] = useState<Motion>("normal");
  const [reduced, setReduced] = useState(false);
  const [sprites, setSprites] = useState(false);
  const [pad, setPad] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    setSprites(readSprites());
    setPad(loadPad());
    setMotion(readMotion());
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const effectiveMotion: Motion = reduced ? "off" : motion;
  return {
    reach, reduced, motion: effectiveMotion,
    choose(mode: Motion) {
      setMotion(mode);
      saveMotion(mode);
    },
    sprites: { enabled: sprites, toggle() {
      setSprites(!sprites);
      saveSprites(!sprites);
    } },
    pad: { enabled: pad, toggle() {
      setPad(!pad);
      savePad(!pad);
    } },
  };
}

function Switch({ label, hint, enabled, toggle }: {
  label: string; hint: string; enabled: boolean; toggle: () => void;
}) {
  return <div className="menu-setting">
    <span>{label}<small>{hint}</small></span>
    <button className="menu-switch" role="switch" aria-label={label} aria-checked={enabled} onClick={toggle} />
  </div>;
}

export function keepFocus(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, a[href]");
  const first = controls[0], last = controls[controls.length - 1];
  if (event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

type MenuProps = {
  placement?: boolean;
  retry?: () => void;
  view?: ReturnType<typeof useBoardView>;
  storyHref?: string;
  outcome?: BattleState["outcome"];
  pause: (paused: boolean) => void;
  settings: ReturnType<typeof useBattleSettings>;
};

export function BattleMenu({ storyHref, outcome, pause, settings, view, placement, retry }: MenuProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [question, ask] = useState<"restart" | "leave" | null>(null);
  const canRestart = !placement && outcome === null && !!retry;
  const close = () => dialog.current?.close();

  return <>
    <button ref={trigger} aria-haspopup="dialog" className="menu-trigger" onClick={() => {
      pause(true);
      dialog.current?.showModal();
    }}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor"
        strokeWidth="2.4" strokeLinecap="round" /></svg>Menu
    </button>
    <dialog className="battle-menu" ref={dialog} aria-labelledby="menu-title" onKeyDown={keepFocus}
      onClick={event => {
        event.stopPropagation();
        if (event.target === event.currentTarget) close();
      }} onClose={() => {
        ask(null);
        pause(false);
        trigger.current?.focus({ preventScroll: true });
      }}>
      <section>
        <h2 id="menu-title">Battle menu</h2>
        {question ? <>
          <p>{question === "restart"
            ? "Restart battle? Your progress in this fight will be lost."
            : "Leave battle? Your progress in this fight will be lost and you will return to the story."}</p>
          <div className="actions">
            {question === "restart"
              ? <button onClick={retry}>Restart</button>
              : <Link href={storyHref!} replace>Leave</Link>}
            <button autoFocus className="primary" onClick={close}>Stay</button>
          </div>
        </> : <>
          <div className="display-options">
          <div className="menu-setting">
            Motion
            <div className="motion-options" role="group" aria-label="Motion">
              {(["normal", "fast", "off"] as const).map(mode =>
                <button key={mode} disabled={settings.reduced} aria-pressed={settings.motion === mode}
                  onClick={() => settings.choose(mode)}>{mode[0].toUpperCase() + mode.slice(1)}</button>)}
            </div>
          </div>
          {view && <div className="menu-setting view-choice">
            View
            <div className="motion-options" role="group" aria-label="View">
              <button aria-pressed={!view.diamonds} onClick={() => view.choose("top")}>Top view</button>
              <button aria-pressed={view.diamonds} onClick={() => view.choose("diamonds")}>Diamonds</button>
            </div>
          </div>}
          </div>
          {settings.reduced && <small>Your device’s reduced motion setting controls motion.</small>}
          {view?.diamonds && <Switch label="Sprites (test)" hint="Fighters and Scouts as figures" {...settings.sprites} />}
          <Switch label="Direction pad" hint="Arrows under the board move a cursor" {...settings.pad} />
          {!placement && <Switch label="Enemy reach" hint="Same as the Reach button" {...settings.reach} />}
          <div className={canRestart ? "actions fight-actions" : "actions"}>
            <button className="primary" onClick={close}>Resume</button>
            {canRestart && <button onClick={() => ask("restart")}>Restart battle</button>}
            {placement ? <BattleBack storyHref={storyHref} /> : shouldConfirmLeave(storyHref, outcome)
              ? <button onClick={() => ask("leave")}>Leave battle</button>
              : <Link href={storyHref ?? "/battle"} replace={!!storyHref}>Leave battle</Link>}
          </div>
        </>}
      </section>
    </dialog>
  </>;
}
