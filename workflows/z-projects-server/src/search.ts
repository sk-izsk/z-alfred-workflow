import { createHash } from "node:crypto";
import type { Project } from "./projects.ts";
const topicHash = (value: string): string => createHash("sha256").update(value).digest("hex").slice(0, 16);

const filler = new Set(
  "a an the my our your me i we you can could would please show find search list run start stop open launch look looking up for all any some project projects script scripts based on about related relating to with of in that which have has is are using built give want need".split(
    " ",
  ),
);
const aliases: Record<string, string> = {
  yt: "youtube",
  py: "python",
  python3: "python",
  js: "javascript",
  nodejs: "javascript",
  node: "javascript",
  ts: "typescript",
  website: "web",
  websites: "web",
  webpages: "web",
  frontend: "web",
  frontends: "web",
  servers: "server",
};
export const words = (value: string): string[] =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) || [];
const canonical = (token: string): string => aliases[token] || token;
/** README words are hashed, so the discovery cache never becomes a copy of a project's README. */
export const topicHashes = (value: string): string[] =>
  [
    ...new Set(
      words(value)
        .filter((w) => w.length > 2 && w.length < 40 && !filler.has(w))
        .slice(0, 3000)
        .map((w) => topicHash(canonical(w))),
    ),
  ].slice(0, 1000);
export const queryWords = (query: string): string[] => [
  ...new Set(
    words(query)
      .map(canonical)
      .filter((w) => !filler.has(w)),
  ),
];
const near = (query: string, token: string): boolean => {
  if (query.length < 4 || Math.abs(query.length - token.length) > 1) return false;
  // One insertion/deletion/substitution or transposition; short unrelated words do not get fuzzy matches.
  if (query.length === token.length) {
    const bad = [...query].flatMap((ch, i) => (ch === token[i] ? [] : [i]));
    return (
      bad.length === 1 ||
      (bad.length === 2 &&
        bad[1] === bad[0]! + 1 &&
        query[bad[0]!] === token[bad[1]!] &&
        query[bad[1]!] === token[bad[0]!])
    );
  }
  const shorter = query.length < token.length ? query : token,
    longer = query.length < token.length ? token : query;
  for (let i = 0; i < longer.length; i++)
    if (longer.slice(0, i) + longer.slice(i + 1) === shorter) return true;
  return false;
};
const fieldScore = (query: string, text: string, weight: number): number => {
  const tokens = words(text).map(canonical);
  if (tokens.includes(query)) return weight;
  if (tokens.some((t) => t.startsWith(query))) return weight * 0.7;
  if (query.length >= 3 && tokens.some((t) => t.includes(query))) return weight * 0.5;
  if (tokens.some((t) => near(query, t))) return weight * 0.35;
  return 0;
};
export const searchProjects = (
  projects: Project[],
  query: string,
  running = new Set<string>(),
): Project[] => {
  const requested = queryWords(query);
  if (!requested.length) return projects;
  return projects
    .flatMap((p) => {
      const scores = requested.map((term) =>
        Math.max(
          fieldScore(term, p.name, 100),
          fieldScore(term, p.path, 35),
          fieldScore(term, `${p.description || ""} ${(p.keywords || []).join(" ")}`, 60),
          fieldScore(term, p.scripts.map((s) => `${s.name} ${s.kind} ${s.command}`).join(" "), 20),
          fieldScore(term, running.has(p.path) ? "running active" : "stopped inactive", 40),
          p.topics?.includes(topicHash(term)) ? 12 : 0,
        ),
      );
      return scores.every((s) => s > 0) ? [{ project: p, score: scores.reduce((sum, s) => sum + s, 0) }] : [];
    })
    .toSorted((a, b) => b.score - a.score || a.project.name.localeCompare(b.project.name))
    .map((item) => item.project);
};
export const searchScripts = <T extends { name: string; command: string; kind: string }>(
  scripts: T[],
  query: string,
): T[] => {
  const requested = queryWords(query);
  return scripts.filter((s) =>
    requested.every((term) => fieldScore(term, `${s.name} ${s.kind} ${s.command}`, 1) > 0),
  );
};
