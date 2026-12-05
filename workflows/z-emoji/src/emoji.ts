import data from "../assets/emoji.json" with { type: "json" };
import { join } from "node:path";
import { dataDir, readJson, writeJson, str } from "./env.ts";
export type Emoji = {
  id: string;
  emoji: string;
  version: number;
  name: string;
  group: string;
  subgroup: string;
  shortcode: string;
};
export const emojis: Emoji[] = data;
export const groups = [...new Set(emojis.map((e) => e.group))];
export const base = (text: string): string =>
  text.replace(/[\u{1F3FB}-\u{1F3FF}]/gu, "").replace(/\uFE0F/g, "");
export const variants = (entry: Emoji): Emoji[] => emojis.filter((e) => base(e.emoji) === base(entry.emoji));
export const find = (id: string): Emoji => {
  const value = emojis.find((e) => e.id === id);
  if (!value) throw new Error("Select an emoji.");
  return value;
};
export type Preferences = { favorites: string[]; recent: string[]; layout: "list" | "grid"; tone: number };
const knownEmoji = (values: unknown) =>
  Array.isArray(values) ? values.filter((v) => typeof v === "string" && emojis.some((e) => e.id === v)) : [];
export const preferences = (): Preferences => {
  const raw = readJson<Partial<Preferences>>(join(dataDir(), "preferences.json"), {});
  return {
    favorites: knownEmoji(raw.favorites),
    recent: knownEmoji(raw.recent).slice(0, 80),
    layout: raw.layout === "list" ? "list" : "grid",
    tone: Number.isInteger(raw.tone) && Number(raw.tone) >= 0 && Number(raw.tone) <= 5 ? Number(raw.tone) : 0,
  };
};
export const record = (id: string): void => {
  find(id);
  const p = preferences();
  p.recent = [id, ...p.recent.filter((e) => e !== id)].slice(0, 80);
  writeJson(join(dataDir(), "preferences.json"), p);
};
export const favorite = (id: string): void => {
  find(id);
  const p = preferences();
  p.favorites = p.favorites.includes(id) ? p.favorites.filter((e) => e !== id) : [id, ...p.favorites];
  writeJson(join(dataDir(), "preferences.json"), p);
};
export const search = (query: string, category: string, parent = ""): Emoji[] => {
  const p = preferences(),
    words = query.toLowerCase().replace(/_/g, " ").replace(/:/g, "").split(/\s+/).filter(Boolean),
    max = Number(str("max_version", "17")) || 17;
  let pool = parent
    ? variants(find(parent))
    : category === "Recent"
      ? p.recent.map(find)
      : category === "Favorites"
        ? p.favorites.map(find)
        : emojis.filter((e) => category === "All" || e.group === category);
  if (
    !parent &&
    category !== "Favorites" &&
    category !== "Recent" &&
    !/skin tone/i.test(query) &&
    !/[\u{1F3FB}-\u{1F3FF}]/u.test(query)
  ) {
    const families = new Map<string, Emoji[]>();
    for (const entry of pool) {
      const key = base(entry.emoji);
      const family = families.get(key) || [];
      family.push(entry);
      families.set(key, family);
    }
    const tone = p.tone ? String.fromCodePoint(0x1f3fa + p.tone) : "";
    pool = [...families.values()].map(
      (family) =>
        family.find((entry) => {
          const modifiers = entry.emoji.match(/[\u{1F3FB}-\u{1F3FF}]/gu) || [];
          return tone ? modifiers.length > 0 && modifiers.every((m) => m === tone) : modifiers.length === 0;
        }) ||
        family.find((entry) => !/[\u{1F3FB}-\u{1F3FF}]/u.test(entry.emoji)) ||
        family[0]!,
    );
  }
  return pool
    .filter(
      (e) =>
        e.version <= max &&
        words.every((word) =>
          `${e.name} ${e.group} ${e.subgroup} ${e.emoji} ${e.shortcode}`.toLowerCase().includes(word),
        ),
    )
    .slice(0, 500);
};

export const setLayout = (layout: "list" | "grid"): void => {
  const p = preferences();
  p.layout = layout;
  writeJson(join(dataDir(), "preferences.json"), p);
};

export const setTone = (tone: number): void => {
  if (!Number.isInteger(tone) || tone < 0 || tone > 5) throw Error("Choose a valid skin tone.");
  const p = preferences();
  p.tone = tone;
  writeJson(join(dataDir(), "preferences.json"), p);
};
