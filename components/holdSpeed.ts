type Source = number | string;

// A press belongs to playback from pointer-down, even if the clip ends before release.
export function speedHold(playing: () => boolean, change: (doubled: boolean) => void) {
  let source: Source | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let doubled = false;
  function start(input: Source) {
    if (!playing()) return false;
    if (source === undefined) {
      source = input;
      timer = setTimeout(() => {
        if (!playing()) return;
        doubled = true;
        change(true);
      }, 300);
    }
    return true;
  }
  function release(input?: Source) {
    if (input !== undefined && source !== input) return;
    clearTimeout(timer);
    source = undefined;
    if (doubled) change(false);
    doubled = false;
  }
  return { start, release, get touchHeld() { return doubled && typeof source === "number"; } };
}

export function listenForHold(hold: ReturnType<typeof speedHold>, grid: HTMLElement) {
  // Once a long press has taken effect, native panning would cancel its pointer.
  function pan(event: TouchEvent) {
    if (hold.touchHeld && event.cancelable) event.preventDefault();
  }
  const cancel = () => hold.release();
  function down(e: KeyboardEvent) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    // Preserve keyboard activation on action buttons and dialogs.
    if (e.target instanceof Element && e.target.closest("button, a, summary, dialog") &&
        !e.target.closest(".direction-pad button:last-child")) return;
    if (hold.start(e.key)) e.preventDefault();
  }
  const up = (e: KeyboardEvent) => hold.release(e.key);
  grid.addEventListener("touchmove", pan, { passive: false });
  window.addEventListener("keydown", down, true);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", cancel);
  return () => {
    cancel();
    grid.removeEventListener("touchmove", pan);
    window.removeEventListener("keydown", down, true);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", cancel);
  };
}
