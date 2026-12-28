import { z } from "zod";
import { TEST_TOOLS } from "../../../src/story/testTools";
import { withOpenEnds } from "../../../src/story/playtest";
import { storySchema } from "../../../src/story/schema";
import { prepareStoryScreen } from "../../../src/story/storyBattle";
import vocab from "../../../data/vocab.json";

export const runtime = "nodejs";
const limit = 300 * 1024;
const body = z.strictObject({ story: z.looseObject({ id: z.literal("playtest") }) });
const locations = z.object({ scenes: z.array(z.object({
  id: z.string(), lines: z.array(z.unknown()).optional(),
})) });

function explain(error: z.ZodError, raw: unknown) {
  const scenes = locations.safeParse(raw).data?.scenes ?? [];
  return error.issues.map(issue => {
    const [key, index, field, offset] = issue.path;
    const scene = key === "scenes" && typeof index === "number" ? scenes[index] : undefined;
    if (!scene) {
      if (issue.code === "custom") {
        for (const scene of scenes) {
          const i = scene.lines?.findIndex(line => {
            const speaker = z.object({ speaker: z.string() }).safeParse(line).data?.speaker;
            return speaker && issue.message === "Unknown speaker " + speaker.trim() + " in " + scene.id + ".";
          });
          if (i !== undefined && i >= 0) return issue.message + " (" + scene.id + ", line " + (i + 1) + ")";
        }
        return issue.message;
      }
      return "Check " + (issue.path.join(".") || "the story fields") + ". " + issue.message;
    }
    if (field === "lines" && typeof offset === "number") {
      const line = z.object({ speaker: z.string(), expression: z.unknown().optional() })
        .safeParse(scene.lines?.[offset]).data;
      const reason = line && !z.enum(vocab.expressions).safeParse(line.expression).success
        ? "A spoken line needs a known expression." : issue.message;
      return reason + " (" + scene.id + ", line " + (offset + 1) + ")";
    }
    return issue.message + " (" + scene.id + (field ? ", " + String(field) : "") + ")";
  });
}

function failure(errors: string[], status = 400) {
  return Response.json({ ok: false, errors }, { status });
}

export async function POST(request: Request) {
  if (!TEST_TOOLS) return new Response(null, { status: 404 });
  const tooLarge = () => failure(["Keep the request at or below 300 KB."], 413);
  if (Number(request.headers.get("content-length")) > limit) return tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return failure(["Send a story to check."]);
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  let input: unknown;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return tooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    input = JSON.parse(text + decoder.decode());
  } catch {
    return failure(["Send the story as valid JSON."]);
  }
  const parsed = body.safeParse(input);
  if (!parsed.success) return failure(["Send a story with the id playtest."]);
  try {
    const { story, openEnds } = withOpenEnds(parsed.data.story);
    const result = storySchema.safeParse(story);
    if (!result.success) return failure(explain(result.error, story));
    const battles = [];
    for (const { id, next } of result.data.scenes) {
      if (next.type !== "battle") continue;
      try {
        battles.push({ id, ...prepareStoryScreen(result.data, next) });
      } catch {
        return failure(["Cannot prepare battle " + next.battle + " (" + id + ")."]);
      }
    }
    return Response.json({ ok: true, story: result.data, battles, openEnds });
  } catch {
    return failure(["Could not check the story and its battle files."], 500);
  }
}
