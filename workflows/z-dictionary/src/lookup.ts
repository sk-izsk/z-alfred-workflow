import { join } from "node:path";
import { exec } from "../../../shared/proc.ts";
import { workflowEnv } from "../../../shared/env.ts";
import { definitions, normalize, type Entry } from "./api.ts";
const { workflowDir } = workflowEnv("com.izsk.dictionary");
export const appleDefinition = async (word: string): Promise<string> => {
  const output = await exec(
    "/usr/bin/osascript",
    ["-l", "JavaScript", join(workflowDir(), "bin/dictionary.js"), word],
    { timeoutMs: 4000 },
  );
  const result = JSON.parse(output);
  if (result.error || typeof result.text !== "string") throw new Error("Apple Dictionary is unavailable.");
  return result.text.slice(0, 100000);
};
export const lookupWord = async (
  input: string,
  fresh = false,
  online = true,
  native: (word: string) => Promise<string> = appleDefinition,
  fallback: (word: string, fresh: boolean) => Promise<Entry> = definitions,
): Promise<Entry> => {
  const word = normalize(input);
  if (!word) throw new Error("Enter a word first.");
  let nativeText = "";
  try {
    nativeText = await native(word);
  } catch {
    // Apple dictionaries may be unavailable or not downloaded; the documented online fallback can still answer.
    if (!online) throw new Error("Apple Dictionary is unavailable; online fallback is disabled.");
  }
  if (nativeText)
    return {
      word,
      phonetic: "",
      nativeText,
      senses: [{ part: "Apple Dictionary", definition: nativeText, example: "" }],
      synonyms: [],
      antonyms: [],
      related: [],
      licenses: [],
      at: Date.now(),
      notice: "",
    };
  if (!online) throw new Error("No Apple Dictionary entry found; online fallback is disabled.");
  return fallback(word, fresh);
};
