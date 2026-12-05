import { createHash } from "node:crypto";
import { join } from "node:path";
import { normalize, requestJSON, type Entry, type Fetcher } from "./api.ts";
import { cacheDir, readJson, writeJson } from "./env.ts";
import { nativeExcerpts } from "./excerpts.ts";
import { grammar } from "./grammar.ts";
export type Sentence = { text: string; id: number; owner: string; license: string };
export type ExampleResult = { sentences: Sentence[]; at: number; notice: string };
export const meaningExamples = (entry: Entry): string[] =>
  entry.nativeText
    ? nativeExcerpts(entry.nativeText)
        .senses.map((v) => v.example)
        .filter(Boolean)
    : entry.senses
        .slice(0, 3)
        .map((v) => v.example)
        .filter(Boolean);
const key = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const additionalExamples = (entry: Entry, limit = 10): Sentence[] => {
  const seen = new Set(meaningExamples(entry).map(key));
  const local = entry.nativeText
    ? nativeExcerpts(entry.nativeText, 20).examples
    : entry.senses.map((v) => v.example);
  return [
    ...local.map((text) => ({ text, id: 0, owner: "", license: "" })),
    ...(entry.moreExamples?.sentences || []),
  ]
    .filter((v) => {
      const k = key(v.text);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
};
export const parseSentences = (raw: unknown, terms: string[]): Sentence[] => {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { data?: unknown }).data))
    throw Error("Invalid sentence response.");
  const result: Sentence[] = [];
  for (const row of (raw as { data: unknown[] }).data.slice(0, 40)) {
    if (!row || typeof row !== "object") continue;
    const s = row as Record<string, unknown>;
    if (
      s.lang !== "eng" ||
      s.is_unapproved !== false ||
      !Number.isSafeInteger(s.id) ||
      Number(s.id) <= 0 ||
      typeof s.text !== "string" ||
      s.text.length > 500 ||
      typeof s.owner !== "string" ||
      !s.owner ||
      !["CC BY 2.0 FR", "CC0 1.0"].includes(String(s.license))
    )
      continue;
    const sentence = " " + key(s.text) + " ";
    if (!terms.some((w) => sentence.includes(" " + key(w) + " "))) continue;
    result.push({ text: s.text, id: Number(s.id), owner: s.owner.slice(0, 100), license: String(s.license) });
  }
  return result;
};
export const fetchExamples = async (
  entry: Entry,
  fresh = false,
  fetcher: Fetcher = fetch,
): Promise<ExampleResult> => {
  const word = normalize(entry.word);
  if (!word) throw Error("Enter a word first.");
  const forms = grammar(entry);
  const terms = [...new Set([word, ...(forms?.forms.map((v) => v.text) || [])])].slice(0, 7);
  const file = join(
    cacheDir(),
    "examples-v1-" + createHash("sha256").update(terms.join("|")).digest("hex") + ".json",
  );
  const cached = readJson<ExampleResult | null>(file, null);
  if (cached && !fresh && Date.now() - cached.at < 7 * 86400000) return cached;
  // Query forms separately so frequent present-tense matches cannot crowd out past/future usages.
  const queries = [
    ...new Set([
      word,
      ...["Past", "Present participle", "Past participle", "Future"].flatMap(
        (label) => forms?.forms.filter((v) => v.label === label).map((v) => v.text) || [],
      ),
    ]),
  ].slice(0, 5);
  const replies = await Promise.allSettled(
    queries.map(async (term) => {
      const url = new URL("https://api.tatoeba.org/v1/sentences");
      for (const [k, v] of Object.entries({
        lang: "eng",
        q: '"' + term + '"',
        sort: "relevance",
        limit: "8",
        is_unapproved: "no",
        is_orphan: "no",
        showtrans: "none",
      }))
        url.searchParams.set(k, v);
      return parseSentences(await requestJSON(url, fetcher), [term]);
    }),
  );
  const groups = replies.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const failed = replies.some((r) => r.status === "rejected");
  const seen = new Set<number>();
  const sentences: Sentence[] = [];
  for (let i = 0; i < 8; i++)
    for (const group of groups) {
      const sentence = group[i];
      if (sentence && !seen.has(sentence.id)) {
        seen.add(sentence.id);
        sentences.push(sentence);
      }
    }
  const result = {
    sentences: sentences.length ? sentences : failed ? cached?.sentences || [] : [],
    at: Date.now(),
    notice: failed ? "Some additional examples are unavailable. Try Refresh." : "",
  };
  // A failed request is never cached as an absence. Partial results remain usable.
  if (!failed) writeJson(file, result);
  return result;
};
