import type { Story } from "../../src/story/schema";
import type { ScreenBattle } from "../screenBattle";
export const storyKey = "legendsmith:playtest:story";

type Checked = {
  ok: true;
  story: Story;
  battles: (ScreenBattle & { id: string })[];
  openEnds: string[];
};
export type State = {
  raw: string | null;
  checked?: Checked;
  errors?: string[];
};

export async function check(story: unknown): Promise<Checked | { ok: false; errors: string[] }> {
  try {
    const response = await fetch("/api/playtest", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ story }),
    });
    return await response.json();
  } catch {
    return { ok: false, errors: ["Could not reach the story check. Try again."] };
  }
}

export async function restore(): Promise<State> {
  let raw = null;
  try {
    raw = localStorage.getItem(storyKey);
    if (!raw) return { raw };
    const result = await check(JSON.parse(raw));
    return result.ok ? { raw, checked: result } : { raw, errors: result.errors };
  } catch {
    return { raw, errors: ["Could not read the saved playtest story."] };
  }
}

