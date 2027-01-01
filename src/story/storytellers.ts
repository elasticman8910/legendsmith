import { z } from "zod";
import type { SavedStory } from "./schema";

export const storytellers = [
  {
    id: "dawn", name: "Dawn", title: "the Goddess",
    description: "Watches from above. Plain and a little fond.",
    greeting: "You called. I am listening.",
    protest: "You would send me away? I have watched you since the first page.",
    stay: "Good. I had not finished watching.",
    go: "Go, then. I will still be watching. I always am.",
    away: "The story waits for you at {place}, {days} away. I will keep the light on.",
    reading: "The story is waiting at {place}. Go on, read.",
    choice: "A choice waits for you at {place}. None of them is a trap.",
    fight: "A fight stands in your way: {title}. To win: {goal}.",
    stuck: "{title} has turned you back before. There is no shame in returning stronger.",
    open: "What comes next is not written yet. Copy your turn and it will be.",
    chapter: "A chapter has closed behind you. The next one opens when you are ready.",
    finished: "This story is told. You may begin it again.",
    replies: ["I hear you. It will shape what comes next.", "So be it. Watch the road ahead.", "It is noted, and it will matter."],
    none: "You have asked much of me this chapter. Ask again when the next one begins.",
  },
  {
    id: "echo", name: "Echo", title: "the Bard",
    description: "Has told this in a hundred taverns. This is the best version.",
    greeting: "Ah, my favourite listener. What shall we do with the tale?",
    protest: "Replace me? Mid-song? The audience will riot.",
    stay: "Ha! I knew you had taste.",
    go: "Fine! But I am keeping the good verses.",
    away: "The next verse is at {place}, {days} from here. Off you go!",
    reading: "We left our heroes at {place}, mid-breath. Read on!",
    choice: "A choice at {place}, and the whole room leaning in. Pick one.",
    fight: "Here comes the loud part: {title}. To win: {goal}.",
    stuck: "{title} again? Every good song has a verse where it goes badly. Here is how the next one goes better.",
    open: "The next verse is not written. Copy your turn and I will have it by morning.",
    chapter: "End of the chapter! Catch your breath, then turn the page.",
    finished: "And that is the end of the song. Shall I start it over?",
    replies: ["Oh, that is good. I am stealing it.", "Consider it woven in.", "The audience will love that."],
    none: "Five requests in one chapter! Save some for the next.",
  },
  {
    id: "ink", name: "Ink", title: "the Chronicler",
    description: "Dry and exact. Will note your objections.",
    greeting: "Recording. State your request.",
    protest: "A change of chronicler is requested. For the record, I object.",
    stay: "Request withdrawn. The record will be kind to you.",
    go: "Objection noted. Handing over the pen. It is a very good pen.",
    away: "Next entry: {place}. Distance: {days}. Travel when ready.",
    reading: "Current position: {place}. Unread lines remain.",
    choice: "A decision is pending at {place}. All options are valid.",
    fight: "Next entry: {title}. Condition for victory: {goal}.",
    stuck: "{title}: attempted, not won. The following measures are available.",
    open: "The next scene has not been written. Copy your turn to proceed.",
    chapter: "Chapter closed and filed. Proceed to the next when ready.",
    finished: "The record is complete. It may be started again.",
    replies: ["Noted.", "Entered in the record. It takes effect from the next scene.", "Recorded. I make no comment."],
    none: "Five requests logged this chapter. The limit resets with the next.",
  },
  {
    id: "hush", name: "Hush", title: "the Dreamweaver",
    description: "Slow and soft. Tells it like a bedtime story.",
    greeting: "Shh. I am here. Tell me slowly.",
    protest: "Oh. Did I put you to sleep a little too well?",
    stay: "Mm. Good. Stay under the blanket.",
    go: "All right. I will tuck the story in for them. Sweet dreams.",
    away: "The story is resting at {place}, {days} away. There is no hurry.",
    reading: "The story is resting at {place}. Read a little more.",
    choice: "There is a choice at {place}. Take your time with it.",
    fight: "There is a fight ahead, {title}. To win: {goal}. No hurry.",
    stuck: "{title} was hard on you. Rest a moment. Then try one of these.",
    open: "The next part is still being dreamed. Copy your turn, and it will come.",
    chapter: "That chapter is tucked in. The next one is waiting, softly.",
    finished: "The story is asleep now. You can wake it again.",
    replies: ["Mm. I will fold that in.", "It will be there when you wake.", "Softly, then. It is done."],
    none: "That is enough wishing for one chapter. More when the next begins.",
  },
  {
    id: "fate", name: "Fate", title: "the Destinykeeper",
    description: "Knows how it could end. Relaxed about it. Talks like a friend.",
    greeting: "Hey. What do you need?",
    protest: "Wow. Okay. You know I can see how this ends, right?",
    stay: "Knew it. Literally.",
    go: "Fine, fine. No hard feelings. Mostly.",
    away: "It's all waiting at {place}, {days} out. The map's right there.",
    reading: "You are at {place}. Nothing is stopping you, keep reading.",
    choice: "You have a call to make at {place}. Honestly, any of them works.",
    fight: "Next up is a fight: {title}. To win: {goal}.",
    stuck: "Okay, {title} did not go great. It happens. Here is what I would try.",
    open: "I have not written that part yet. Copy your turn and I will get to it.",
    chapter: "That is a chapter done. Hit Next chapter whenever you like.",
    finished: "That is the story. Want to run it back?",
    replies: ["Sure, I can do that.", "Done. You will see it soon.", "Got it. That changes things a little."],
    none: "That is five for this chapter. Hit me again next chapter.",
  },
] as const;

export const storytellerId = z.enum(storytellers.map(s => s.id));
export type StorytellerId = z.infer<typeof storytellerId>;
export const voice = (id: StorytellerId) => storytellers.find(s => s.id === id)!;

export const requestSchema = z.strictObject({
  chapter: z.string().trim().min(1),
  scene_id: z.string().trim().min(1),
  text: z.string().transform(text => text.trim().replace(/\s+/g, " ")).pipe(z.string().min(1).max(300)),
});

export function requestsLeft(save: SavedStory, chapter: string) {
  return Math.max(0, 5 - save.requests.filter(r => r.chapter === chapter).length);
}

export function addRequest(save: SavedStory, chapter: string, text: string, now: string): SavedStory {
  if (save.finished || !requestsLeft(save, chapter)) return save;
  const request = requestSchema.safeParse({ chapter, scene_id: save.after ?? save.scene_id, text });
  return request.success ? { ...save, requests: [...save.requests, request.data], updated_at: now } : save;
}
