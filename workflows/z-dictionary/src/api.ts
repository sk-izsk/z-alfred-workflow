import { createHash } from "node:crypto";
import { join } from "node:path";
import { cacheDir, readJson, writeJson } from "./env.ts";

export type Fetcher = (url: URL, options?: RequestInit) => Promise<Response>;
export type Sense = { part: string; definition: string; example: string };
export type Entry = {
  word: string;
  nativeText?: string;
  moreExamples?: import("./examples.ts").ExampleResult;
  suggestionsLoaded?: boolean;
  phonetic: string;
  senses: Sense[];
  synonyms: string[];
  antonyms: string[];
  related: string[];
  licenses: { name: string; url: string }[];
  at: number;
  notice: string;
};
const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === "string" ? v.slice(0, 10000).trim() : "");
export const words = (values: unknown[], word: string): string[] => {
  const unique = new Map<string, string>();
  for (const value of values) {
    const term = text(value),
      key = term.toLowerCase();
    if (term && term.length <= 100 && key !== word.toLowerCase() && !unique.has(key)) unique.set(key, term);
    if (unique.size >= 60) break;
  }
  return [...unique.values()];
};
export const normalize = (value: string): string => {
  const word = value.normalize("NFC").trim().replace(/\s+/g, " ");
  if (word.length > 100 || (word && !/^[\p{L}\p{M}][\p{L}\p{M}\p{N}'’ -]*$/u.test(word)))
    throw new Error("Enter a word or short phrase, up to 100 characters.");
  return word;
};
export const parseEntry = (raw: unknown, word: string): Entry => {
  if (!Array.isArray(raw)) throw new Error("Invalid dictionary response.");
  const entry: Entry = {
    word,
    phonetic: "",
    senses: [],
    synonyms: [],
    antonyms: [],
    related: [],
    licenses: [],
    at: Date.now(),
    notice: "",
  };
  for (const value of raw.slice(0, 20)) {
    const item = record(value);
    entry.phonetic ||=
      text(item.phonetic) ||
      list(item.phonetics)
        .map((v) => text(record(v).text))
        .find(Boolean) ||
      "";
    const license = record(item.license);
    const url = text(license.url);
    if (/^https:\/\/creativecommons\.org\/[A-Za-z0-9/._-]+$/.test(url) && text(license.name))
      entry.licenses.push({ name: text(license.name), url });
    for (const meaningValue of list(item.meanings).slice(0, 30)) {
      const meaning = record(meaningValue);
      entry.synonyms.push(...words(list(meaning.synonyms), word));
      entry.antonyms.push(...words(list(meaning.antonyms), word));
      for (const senseValue of list(meaning.definitions).slice(0, 50)) {
        const sense = record(senseValue);
        if (text(sense.definition))
          entry.senses.push({
            part: text(meaning.partOfSpeech),
            definition: text(sense.definition),
            example: text(sense.example),
          });
        entry.synonyms.push(...words(list(sense.synonyms), word));
        entry.antonyms.push(...words(list(sense.antonyms), word));
      }
    }
  }
  entry.senses = entry.senses.slice(0, 200);
  entry.synonyms = words(entry.synonyms, word);
  entry.antonyms = words(entry.antonyms, word);
  entry.licenses = [...new Map(entry.licenses.map((v) => [v.url, v])).values()];
  if (!entry.senses.length) throw new Error("No definitions were returned for this word.");
  return entry;
};
export const requestJSON = async (url: URL, fetcher: Fetcher = fetch): Promise<unknown> => {
  const response = await fetcher(url, { signal: AbortSignal.timeout(8000), redirect: "error" });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(
      response.status === 429
        ? "Provider rate limit reached. Try again later."
        : "Word provider is unavailable.",
    );
  if (Number(response.headers.get("content-length")) > 1_000_000)
    throw new Error("Provider response is too large.");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty provider response.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) throw new Error("Provider response is too large.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Provider returned invalid JSON.");
  }
};
const file = (word: string, group: string): string =>
  join(cacheDir(), group + "-" + createHash("sha256").update(word.toLowerCase()).digest("hex") + ".json");
const DAY = 86400000;
export const definitions = async (word: string, fresh = false, fetcher: Fetcher = fetch): Promise<Entry> => {
  const query = normalize(word);
  if (!query) throw new Error("Enter a word first.");
  const cached = readJson<Entry | null>(file(query, "entry"), null);
  if (cached && !fresh && Date.now() - cached.at < 7 * DAY) return cached;
  try {
    const raw = await requestJSON(
      new URL("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(query)),
      fetcher,
    );
    if (raw === null) throw new Error("No dictionary entry found. Try another spelling or a base word.");
    const entry = parseEntry(raw, query);
    writeJson(file(query, "entry"), entry);
    return entry;
  } catch (e) {
    if (cached)
      return {
        ...cached,
        notice: "Cached definition: refresh failed (" + new Date(cached.at).toLocaleDateString() + ").",
      };
    throw e;
  }
};
export const suggestions = async (word: string, fresh = false, fetcher: Fetcher = fetch) => {
  const query = normalize(word);
  if (!query) throw new Error("Enter a word first.");
  type Suggestions = {
    synonyms: string[];
    antonyms: string[];
    related: string[];
    notice: string;
    at: number;
  };
  const cached = readJson<Suggestions | null>(file(query, "suggestions"), null);
  if (cached && !fresh && Date.now() - cached.at < 7 * DAY) return cached;
  const relations = ["rel_syn", "rel_ant", "ml"] as const;
  const result = await Promise.allSettled(
    relations.map(async (relation) => {
      const url = new URL("https://api.datamuse.com/words");
      url.searchParams.set(relation, query);
      url.searchParams.set("max", "40");
      const raw = await requestJSON(url, fetcher);
      if (!Array.isArray(raw)) throw new Error("Invalid word suggestions.");
      return words(
        raw.map((v) => record(v).word),
        query,
      );
    }),
  );
  const value = (i: number): string[] => (result[i]?.status === "fulfilled" ? result[i].value : []);
  const failed = result.some((r) => r.status === "rejected");
  if (failed && cached) return { ...cached, notice: "Cached suggestions: Datamuse refresh failed." };
  const data = {
    synonyms: value(0),
    antonyms: value(1),
    related: value(2),
    notice: failed ? "Some suggestions are unavailable. Datamuse access or network failed." : "",
    at: Date.now(),
  };
  // Do not turn a transient partial failure into a seven-day cached absence.
  if (!failed) writeJson(file(query, "suggestions"), data);
  return data;
};
