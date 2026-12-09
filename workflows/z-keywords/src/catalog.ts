import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { exec } from "../../../shared/proc.ts";

type Plist = Record<string, any>;
export type Keyword = {
  uid: string;
  keyword: string;
  name: string;
  description: string;
  action: string;
  icon: string;
  withspace: boolean;
};
export type Catalog = { signature: string; entries: Keyword[]; skipped: number };
const inputTypes = new Set(
  ["keyword", "scriptfilter", "filefilter", "listfilter"].map((s) => `alfred.workflow.input.${s}`),
);
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const disabled = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";

/** Only expand declared keyword references; unresolved placeholders are never offered as commands. */
export const keywords = (info: Plist, prefs: Plist, path: string, uid: string): Keyword[] => {
  if (disabled(info.disabled)) return [];
  const values: Plist = { ...info.variables };
  for (const setting of info.userconfigurationconfig ?? []) {
    if (setting.variable && setting.config && "default" in setting.config)
      values[setting.variable] = setting.config.default;
  }
  Object.assign(values, prefs);
  const constants: Plist = {
    alfred_workflow_name: info.name,
    alfred_workflow_description: info.description,
    alfred_workflow_bundleid: info.bundleid,
    alfred_workflow_version: info.version,
    alfred_workflow_uid: uid,
  };
  const expand = (raw: unknown): string => {
    let s = text(raw);
    for (let i = 0; i < 8; i++) {
      const next = s.replace(/\{(var|const):([^}]+)\}/g, (whole, kind, key) => {
        const v = (kind === "var" ? values : constants)[key];
        return v === undefined ? whole : String(v);
      });
      if (next === s) break;
      s = next;
    }
    return s;
  };
  const result: Keyword[] = [];
  for (const object of info.objects ?? []) {
    if (!inputTypes.has(object.type) || disabled(object.disabled) || disabled(object.config?.disabled))
      continue;
    const config = object.config ?? {};
    const raw = expand(config.keyword);
    if (/\{[^}]*\}|[\r\n\0]/u.test(raw)) continue;
    for (const keyword of new Set(
      raw
        .split("||")
        .map((s) => s.trim())
        .filter(Boolean),
    )) {
      result.push({
        uid: `${uid}:${object.uid}:${keyword}`,
        keyword,
        name: text(info.name) || uid,
        description: text(info.description),
        // Labels may refer to credentials; only expand public workflow constants here.
        action: text(config.title || config.text || config.subtext)
          .replace(/\{const:([^}]+)\}/g, (_, key) => text(constants[key]))
          .replace(/\{[^}]+\}/g, "")
          .trim(),
        icon: existsSync(join(path, `${object.uid}.png`))
          ? join(path, `${object.uid}.png`)
          : existsSync(join(path, "icon.png"))
            ? join(path, "icon.png")
            : "icon.png",
        withspace: config.withspace !== false,
      });
    }
  }
  return result;
};

export const preferencesRoot = async (): Promise<string> => {
  if (process.env.alfred_preferences) return join(process.env.alfred_preferences, "workflows");
  try {
    const folder = await exec(
      "/usr/bin/defaults",
      ["read", "com.runningwithcrayons.Alfred-Preferences", "syncfolder"],
      { timeoutMs: 2000 },
    );
    if (folder) return join(folder.replace(/^~(?=\/)/, homedir()), "Alfred.alfredpreferences/workflows");
  } catch {
    // An unset sync folder is normal; use Alfred's standard local preferences.
  }
  return join(homedir(), "Library/Application Support/Alfred/Alfred.alfredpreferences/workflows");
};

const stamp = (path: string): string => {
  try {
    const s = statSync(path);
    return `${s.mtimeMs}:${s.ctimeMs}:${s.size}:${s.ino}`;
  } catch {
    // Missing prefs are normal, and a workflow may disappear during a scan.
    return "missing";
  }
};
const readPlist = async (path: string): Promise<Plist> =>
  JSON.parse(await exec("/usr/bin/plutil", ["-convert", "json", "-o", "-", path], { timeoutMs: 2000 }));

/** Metadata signatures avoid reparsing every plist on every keystroke. Never cache full preferences. */
export const scan = async (root: string, previous?: Catalog): Promise<Catalog> => {
  const dirs = readdirSync(root)
    .filter((uid) => existsSync(join(root, uid, "info.plist")))
    .toSorted();
  const signature = JSON.stringify([
    root,
    ...dirs.map((uid) => [uid, stamp(join(root, uid, "info.plist")), stamp(join(root, uid, "prefs.plist"))]),
  ]);
  if (previous?.signature === signature) return previous;
  const entries: Keyword[] = [];
  let skipped = 0,
    index = 0;
  await Promise.all(
    Array.from({ length: Math.min(6, dirs.length) }, async () => {
      while (index < dirs.length) {
        const uid = dirs[index++]!;
        const path = join(root, uid);
        try {
          const info = await readPlist(join(path, "info.plist"));
          const prefs = existsSync(join(path, "prefs.plist"))
            ? await readPlist(join(path, "prefs.plist"))
            : {};
          entries.push(...keywords(info, prefs, path, uid));
        } catch {
          // Isolate unreadable or malformed workflows; the rest of the installed list remains useful.
          skipped++;
        }
      }
    }),
  );
  entries.sort(
    (a, b) =>
      a.name.localeCompare(b.name) || a.keyword.localeCompare(b.keyword) || a.uid.localeCompare(b.uid),
  );
  return { signature, entries, skipped };
};

export const search = (entries: Keyword[], query: string): Keyword[] => {
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return entries
    .filter((e) =>
      words.every((word) =>
        `${e.keyword} ${e.name} ${e.description} ${e.action}`.toLocaleLowerCase().includes(word),
      ),
    )
    .toSorted(
      (a, b) =>
        Number(b.keyword.toLocaleLowerCase() === query.trim().toLocaleLowerCase()) -
        Number(a.keyword.toLocaleLowerCase() === query.trim().toLocaleLowerCase()),
    );
};

export const searchText = (entry: Keyword): string => entry.keyword + (entry.withspace ? " " : "");
export const item = (e: Keyword) => ({
  uid: e.uid,
  title: `${e.keyword} — ${e.name}`,
  subtitle:
    [e.action, e.description].filter((v, i, all) => v && all.indexOf(v) === i).join(" · ") ||
    "Use this keyword in Alfred",
  arg: searchText(e),
  icon: { path: e.icon },
  text: { copy: e.keyword, largetype: `${e.name}\n${e.keyword}\n${e.description}` },
});
