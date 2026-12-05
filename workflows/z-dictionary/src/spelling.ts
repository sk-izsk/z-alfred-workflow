import { join } from "node:path";
import { exec } from "../../../shared/proc.ts";
import { workflowEnv } from "../../../shared/env.ts";
import { normalize } from "./api.ts";
const { workflowDir } = workflowEnv("com.izsk.dictionary");
export type Guesser = (word: string) => Promise<unknown>;
const nativeGuesses: Guesser = async (word) => {
  const output = await exec(
    "/usr/bin/osascript",
    ["-l", "JavaScript", join(workflowDir(), "bin/spelling.js"), word],
    { timeoutMs: 3000 },
  );
  const result = JSON.parse(output);
  if (result.error) throw Error("Local spelling suggestions unavailable.");
  return result.words;
};
export const spellingSuggestions = async (
  input: string,
  guess: Guesser = nativeGuesses,
): Promise<string[]> => {
  const word = normalize(input);
  if (!word) return [];
  try {
    const raw = await guess(word);
    if (!Array.isArray(raw)) return [];
    const seen = new Set([word.toLowerCase()]);
    const results: string[] = [];
    for (const candidate of raw.slice(0, 40)) {
      if (typeof candidate !== "string") continue;
      // Ignore unsuitable native guesses rather than making them into lookup commands.
      if (candidate.length > 24 || !/^[\p{L}\p{M}][\p{L}\p{M}'’ -]*$/u.test(candidate)) continue;
      const clean = normalize(candidate),
        key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(clean);
      if (results.length === 5) break;
    }
    return results;
  } catch {
    // Spelling is an optional local aid. Failure must leave the original lookup error visible.
    return [];
  }
};
