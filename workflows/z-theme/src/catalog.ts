import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, isAbsolute } from "node:path";

export type Theme = {
  id: string;
  token: string;
  name: string;
  credit: string;
  source: "Installed" | "Built-in";
  path: string;
  fingerprint: string;
  palette: { background: string; text: string; secondary: string; selection: string; selected: string };
};
export type Roots = { installed: string; builtin: string };
// Public built-in identifiers verified against Alfred 6.0.6's appearance metadata.
const builtinIDs: Record<string, string> = {
  "Alfred 6": "theme.bundled.default",
  "Alfred 6 Light": "theme.bundled.6light",
  "Alfred Classic": "theme.bundled.classic",
  "Frosty Teal": "theme.bundled.frostyteal",
  "High Contrast Light": "theme.bundled.highcontrast",
  "Large Avenir": "theme.bundled.modernavenir",
  "macOS Dark": "theme.bundled.macosdark",
  "macOS Light": "theme.bundled.macoslight",
  "Purple Ribbon": "theme.bundled.purpleribbon",
};

const colour = (value: unknown, fallback: string): string =>
  typeof value === "string" && /^#[a-f\d]{6}([a-f\d]{2})?$/i.test(value) ? value : fallback;

export const readTheme = (path: string, id: string, source: Theme["source"]): Theme => {
  if (statSync(path).size > 1_000_000) throw new Error("Theme file is too large.");
  const raw = readFileSync(path, "utf8");
  // Alfred's bundled Classic theme contains a trailing comma. Preserve quoted strings verbatim.
  const json = raw.replace(
    /("(?:[^"\\]|\\.)*")|,\s*(?=[}\]])/g,
    (_match, quoted: string | undefined) => quoted ?? "",
  );
  const value = JSON.parse(json).alfredtheme;
  if (
    !value ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.length > 200 ||
    /[\r\n\0]/u.test(value.name)
  )
    throw new Error("Theme has no valid name.");
  return {
    id: source === "Built-in" ? builtinIDs[value.name] || id : id,
    token: value.name,
    name: value.name,
    credit: typeof value.credit === "string" ? value.credit.slice(0, 200) : "",
    source,
    path,
    fingerprint: createHash("sha256").update(raw).digest("hex"),
    palette: {
      background: colour(value.window?.color, "#202226"),
      text: colour(value.result?.text?.color, "#F5F5F5"),
      secondary: colour(value.result?.subtext?.color, "#BBBBBB"),
      selection: colour(value.result?.backgroundSelected, "#4263AA"),
      selected: colour(value.result?.text?.colorSelected, "#FFFFFF"),
    },
  };
};

const within = (path: string, root: string): boolean => {
  const rel = relative(realpathSync(root), realpathSync(path));
  return !rel.startsWith("..") && !isAbsolute(rel);
};
export const scan = (roots: Roots): { themes: Theme[]; skipped: number } => {
  const themes: Theme[] = [];
  let skipped = 0;
  for (const [source, root] of [
    ["Installed", roots.installed],
    ["Built-in", roots.builtin],
  ] as const) {
    let entries: string[];
    try {
      entries = readdirSync(root);
    } catch {
      // A fresh Alfred installation may have no custom themes yet.
      skipped += source === "Built-in" ? 1 : 0;
      continue;
    }
    for (const entry of entries.toSorted()) {
      if (source === "Built-in" && !entry.endsWith(".alfredappearance")) continue;
      const path = source === "Installed" ? join(root, entry, "theme.json") : join(root, entry);
      try {
        if (!within(path, root)) throw new Error("Theme is outside the theme folder.");
        themes.push(readTheme(path, source === "Installed" ? entry : `builtin:${entry}`, source));
      } catch {
        // Isolate incomplete imports and malformed themes so other themes remain available.
        skipped++;
      }
    }
  }
  return {
    themes: themes.toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    skipped,
  };
};

export const validateTarget = (target: Theme, roots: Roots): void => {
  const themes = scan(roots).themes;
  const current = themes.find((theme) => theme.id === target.id);
  if (
    !current ||
    current.path !== target.path ||
    current.fingerprint !== target.fingerprint ||
    current.token !== target.token ||
    current.name !== target.name ||
    current.source !== target.source
  )
    throw new Error("This theme changed or was removed. Refresh before previewing it.");
  if (themes.some((t) => t.id !== target.id && t.name === target.name))
    throw new Error(
      "Another theme shares this name. Rename duplicates in Alfred Appearance to avoid ambiguity.",
    );
};
export const search = (themes: Theme[], query: string): Theme[] => {
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return themes.filter((theme) =>
    words.every((word) => `${theme.name} ${theme.credit} ${theme.source}`.toLocaleLowerCase().includes(word)),
  );
};

export const forumSearch = (query: string): string => {
  const url = new URL("https://www.alfredforum.com/search/");
  url.search = new URLSearchParams({ q: query.trim(), type: "forums_topic", nodes: "4" }).toString();
  return query.trim() ? url.href : "https://www.alfredforum.com/forum/4-themes/";
};
