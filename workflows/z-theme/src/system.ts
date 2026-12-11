import { existsSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, isAbsolute } from "node:path";
import { exec, run } from "../../../shared/proc.ts";
import { dataDir, readJson, writeJson } from "./env.ts";
import { scan, validateTarget, type Roots, type Theme } from "./catalog.ts";
import type { Current, Dependencies, Session } from "./session.ts";

const plist = async (path: string): Promise<Record<string, string>> => {
  if (!existsSync(path)) return {};
  return JSON.parse(
    await exec("/usr/bin/plutil", ["-convert", "json", "-o", "-", path], { timeoutMs: 3000 }),
  );
};
export const locations = async (): Promise<{ roots: Roots; appearance: string }> => {
  let preferences = process.env.alfred_preferences;
  if (!preferences) {
    const result = await run(
      "/usr/bin/defaults",
      ["read", "com.runningwithcrayons.Alfred-Preferences", "syncfolder"],
      { timeoutMs: 2000 },
    );
    preferences =
      result.code === 0 && result.stdout.trim()
        ? join(result.stdout.trim().replace(/^~(?=\/)/, homedir()), "Alfred.alfredpreferences")
        : join(homedir(), "Library/Application Support/Alfred/Alfred.alfredpreferences");
  }
  const meta = readJson<{ localhash?: string }>(
    join(homedir(), "Library/Application Support/Alfred/prefs.json"),
    {},
  );
  const hash = process.env.alfred_preferences_localhash || meta.localhash || "";
  if (!/^[a-f\d]{40}$/i.test(hash)) throw new Error("Cannot find Alfred's local appearance preferences.");
  const app = (
    await exec(
      "/usr/bin/osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        'ObjC.import("AppKit"); ObjC.unwrap($.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier("com.runningwithcrayons.Alfred").path);',
      ],
      { timeoutMs: 3000 },
    )
  ).trim();
  if (!isAbsolute(app)) throw new Error("Cannot locate the Alfred app. Reopen this workflow inside Alfred.");
  return {
    roots: {
      installed: join(preferences, "themes"),
      builtin: join(app, "Contents/Frameworks/Alfred Framework.framework/Versions/A/Resources"),
    },
    appearance: join(preferences, "preferences/local", hash, "appearance/prefs.plist"),
  };
};
export const currentTheme = async (appearance: string, roots?: Roots): Promise<Current> => {
  const result = await run("/usr/bin/defaults", ["read", "-g", "AppleInterfaceStyle"], { timeoutMs: 2000 });
  const mode = result.code === 0 && /dark/i.test(result.stdout) ? "dark" : "light";
  const prefs = await plist(appearance);
  const id = prefs[mode === "dark" ? "darkthemeuid" : "themeuid"] || "theme.bundled.default";
  const theme = roots ? scan(roots).themes.find((t) => t.id === id) : undefined;
  return { id, mode, ...(theme && { fingerprint: theme.fingerprint }) };
};
const setTheme = async (token: string): Promise<void> => {
  if (!token || token.length > 500 || /[\r\n\0]/u.test(token)) throw new Error("Invalid theme identifier.");
  await exec(
    "/usr/bin/osascript",
    [
      "-e",
      'on run argv\ntell application id "com.runningwithcrayons.Alfred" to set theme (item 1 of argv)\nend run',
      token,
    ],
    { timeoutMs: 5000 },
  );
};
export const dependencies = (roots: Roots, appearance: string): Dependencies => {
  const file = join(dataDir(), "preview-session.json");
  return {
    read: () => readJson<Session | null>(file, null),
    save: (s) => writeJson(file, s),
    current: () => currentTheme(appearance, roots),
    validate: (theme) => validateTarget(theme, roots),
    apply: async (theme: Theme) => {
      await setTheme(theme.token);
      let current = await currentTheme(appearance, roots);
      for (let attempt = 0; attempt < 10 && current.id !== theme.id; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        current = await currentTheme(appearance, roots);
      }
      if (current.id !== theme.id)
        throw new Error("Alfred did not switch to this theme. Try again after refreshing.");
      return current;
    },
    restore: async (original) => {
      const target = scan(roots).themes.find((t) => t.id === original.id);
      if (!target || (original.fingerprint && target.fingerprint !== original.fingerprint))
        throw new Error("The original theme changed or was removed. Choose a theme in Alfred Appearance.");
      validateTarget(target, roots);
      await setTheme(target.token);
      for (let attempt = 0; attempt < 10; attempt++) {
        if ((await currentTheme(appearance)).id === original.id) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error("Alfred has not restored the original theme. Reopen Theme Browser to retry.");
    },
  };
};

/** macOS shlock atomically acquires a PID lock and handles a dead previous owner. */
export const locked = async <T>(
  work: () => Promise<T>,
  file = join(dataDir(), "preview.pid"),
): Promise<T> => {
  const started = Date.now();
  while (true) {
    const result = await run("/usr/bin/shlock", ["-f", file, "-p", String(process.pid)], { timeoutMs: 2000 });
    if (result.code === 0) break;
    if (Date.now() - started > 15_000)
      throw new Error("Another theme operation is still running. Try again.");
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  try {
    return await work();
  } finally {
    if (readFileSync(file, "utf8").trim() === String(process.pid)) rmSync(file);
  }
};
