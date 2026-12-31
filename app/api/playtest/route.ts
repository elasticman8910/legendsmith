import { z } from "zod";
import { TEST_TOOLS } from "../../../src/story/testTools";
import { withOpenEnds } from "../../../src/story/playtest";
import { schemaForStory } from "../../../src/story/schema";
import { prepareStoryScreen } from "../../../src/story/storyBattle";
import vocab from "../../../data/vocab.json";

export const runtime = "nodejs";
const limit = 300 * 1024;
const body = z.strictObject({ story: z.looseObject({}) });
const locations = z.object({ scenes: z.array(z.object({
  id: z.string().trim().catch(""), lines: z.array(z.unknown()).catch([]),
})) });
const spoken = z.object({ speaker: z.string().trim(), expression: z.unknown().optional() });
const expression = z.enum(vocab.expressions);

function explain(error: z.ZodError, raw: unknown) {
  const scenes = locations.safeParse(raw).data?.scenes ?? [];
  // Cross-reference errors from storySchema have no Zod path.
  const speakers = new Map<string, string>();
  for (const scene of scenes) {
    scene.lines.forEach((line, index) => {
      const speaker = spoken.safeParse(line).data?.speaker;
      const message = "Unknown speaker " + speaker + " in " + scene.id + ".";
      if (speaker && !speakers.has(message)) speakers.set(message, scene.id + ", line " + (index + 1));
    });
  }
  return error.issues.map(issue => {
    const [key, index, field, offset] = issue.path;
    const scene = key === "scenes" && typeof index === "number" ? scenes[index] : undefined;
    const id = scene?.id || "scene " + (Number(index) + 1);
    if (scene && field === "lines" && typeof offset === "number") {
      const line = spoken.safeParse(scene.lines[offset]).data;
      const reason = line && !expression.safeParse(line.expression).success
        ? "A spoken line needs a known expression."
        : "Give the line text and use either narration or a speaker with an expression.";
      return reason + " (" + id + ", line " + (offset + 1) + ")";
    }
    const speaker = speakers.get(issue.message);
    if (speaker) return issue.message + " (" + speaker + ")";
    const where = scene ? [id, ...issue.path.slice(2)].join(", ") : issue.path.join(".");
    const suffix = where ? " (" + where + ")" : "";
    if (issue.code === "unrecognized_keys") return "Remove unknown fields: " + issue.keys.join(", ") + "." + suffix;
    if (issue.code === "invalid_type") return "Expected " + issue.expected + "." + suffix;
    if (issue.code === "invalid_union" && field === "next" && offset === "scene") return issue.message + suffix;
    if (issue.code === "invalid_union") return "Check the instruction and its fields." + suffix;
    if (issue.code === "too_small" && issue.origin === "string") return "Enter some text." + suffix;
    return issue.message + suffix;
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
  if (!parsed.success) return failure(["Send one story object."]);
  try {
    const { story, openEnds } = withOpenEnds({ ...parsed.data.story, id: "playtest" });
    const result = schemaForStory(openEnds).safeParse(story);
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
