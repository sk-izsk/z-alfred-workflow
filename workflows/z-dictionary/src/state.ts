import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { cacheDir, readJson, writeJson } from "./env.ts";
import type { Entry } from "./api.ts";
export type Section = "meaning" | "synonyms" | "antonyms" | "related" | "examples" | "tenses";
export type State = {
  id: string;
  query: string;
  returnTo: string;
  section: Section;
  ticket: string;
  requestedAt: number;
  selectedAt?: number;
  at: number;
  entry?: Entry;
  notice: string;
  loading: boolean;
  examplesLoading?: boolean;
  spelling?: string[];
};
const file = (id: string): string => {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Reopen Dictionary.");
  return join(cacheDir(), "window-" + id + ".json");
};
export const save = (s: State): void => writeJson(file(s.id), s);
export const read = (id: string): State => {
  const state = readJson<State | null>(file(id), null);
  if (!state || Date.now() - state.at > 86400000) throw new Error("Reopen Dictionary.");
  return state;
};
export const create = (returnTo = ""): State => {
  const s: State = {
    id: randomUUID(),
    query: "",
    returnTo,
    section: "meaning",
    ticket: randomUUID(),
    requestedAt: 0,
    at: Date.now(),
    notice: "Enter a word or use Look Up Clipboard in Actions.",
    loading: false,
  };
  save(s);
  return s;
};
export const current = (s: State, ticket = s.ticket): boolean => read(s.id).ticket === ticket;
export const begin = (s: State, query: string, startedAt = performance.timeOrigin): boolean => {
  if (startedAt < s.requestedAt) return false;
  s.query = query;
  s.ticket = randomUUID();
  s.requestedAt = startedAt;
  s.entry = undefined;
  s.examplesLoading = false;
  s.spelling = [];
  s.loading = !!query;
  s.notice = query ? "Looking up definitions…" : "Enter a word or use Look Up Clipboard in Actions.";
  save(s);
  return true;
};
