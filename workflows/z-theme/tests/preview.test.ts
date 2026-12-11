import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { forumSearch, readTheme, scan, search, validateTarget, type Theme } from "../src/catalog.ts";
import { sessions, type Current, type Session } from "../src/session.ts";
import { toolWindow } from "../ui/window.ts";
import { locked } from "../src/system.ts";

const makeTheme = (id = "theme.demo.night"): Theme => ({
  id,
  token: id,
  name: "Demo Night",
  credit: "Demo",
  source: "Installed",
  path: "/fixture/theme.json",
  fingerprint: "fixture",
  palette: {
    background: "#121827",
    text: "#FFFFFF",
    secondary: "#CCCCCC",
    selection: "#CAFF70",
    selected: "#15220B",
  },
});
const fixture = () => {
  let stored: Session | null = null;
  let current: Current = { id: "theme.demo.original", mode: "dark" };
  const applied: string[] = [];
  const restored: string[] = [];
  let rejectTarget = false;
  let rejectRestore = false;
  const controller = sessions({
    read: () => (stored ? structuredClone(stored) : null),
    save: (s) => {
      stored = structuredClone(s);
    },
    current: async () => ({ ...current }),
    validate: () => {
      if (rejectTarget) throw new Error("Target changed");
    },
    apply: async (t) => {
      applied.push(t.id);
      current = { ...current, id: t.id };
      return { ...current };
    },
    restore: async (original) => {
      if (rejectRestore) throw new Error("Restore failed");
      restored.push(original.id);
      current = { ...original };
    },
  });
  return {
    controller,
    applied,
    restored,
    read: () => stored,
    external: (id: string, mode = "dark") => {
      current = { id, mode };
    },
    invalidate: () => {
      rejectTarget = true;
    },
    failRestore: () => {
      rejectRestore = true;
    },
  };
};

describe("temporary theme ownership with fake system operations", () => {
  test("selection previews and cancellation restores the captured original", async () => {
    const f = fixture();
    const s = await f.controller.begin();
    await f.controller.select(s.id, makeTheme(), 1);
    expect(f.applied).toEqual(["theme.demo.night"]);
    await f.controller.cancel(s.id);
    expect(f.restored).toEqual(["theme.demo.original"]);
    expect(f.read()?.closed).toBe(true);
  });
  test("Apply keeps the theme and a later quit cannot revert it", async () => {
    const f = fixture();
    const s = await f.controller.begin();
    expect(await f.controller.commit(s.id, makeTheme(), 2)).toBe(true);
    await f.controller.cancel(s.id);
    expect(f.restored).toHaveLength(0);
    expect(f.read()?.committed).toBe(true);
  });
  test("late selection replies and callbacks after closing cannot change the theme", async () => {
    const f = fixture();
    const s = await f.controller.begin();
    await f.controller.select(s.id, makeTheme("theme.new"), 10);
    expect(await f.controller.select(s.id, makeTheme("theme.old"), 5)).toBeNull();
    await f.controller.cancel(s.id);
    expect(await f.controller.select(s.id, makeTheme("theme.late"), 20)).toBeNull();
    expect(f.applied).toEqual(["theme.new"]);
  });
  test("a changed target is rejected before a system operation", async () => {
    const f = fixture();
    const s = await f.controller.begin();
    f.invalidate();
    await expect(f.controller.select(s.id, makeTheme(), 1)).rejects.toThrow("Target changed");
    expect(f.applied).toHaveLength(0);
  });
  test("external changes and appearance-mode switches are preserved on dismissal", async () => {
    for (const mode of ["dark", "light"]) {
      const f = fixture();
      const s = await f.controller.begin();
      await f.controller.select(s.id, makeTheme(), 1);
      f.external("theme.external", mode);
      await f.controller.cancel(s.id);
      expect(f.restored).toHaveLength(0);
    }
  });
  test("preview cannot overwrite a theme changed by the user outside the session", async () => {
    const f = fixture();
    const s = await f.controller.begin();
    f.external("theme.external");
    await expect(f.controller.select(s.id, makeTheme(), 1)).rejects.toThrow("outside");
    expect(f.applied).toHaveLength(0);
  });
  test("reopening recovers an unfinished preview and ignores the old window's quit", async () => {
    const f = fixture();
    const a = await f.controller.begin();
    await f.controller.select(a.id, makeTheme(), 1);
    const b = await f.controller.begin();
    expect(f.restored).toEqual(["theme.demo.original"]);
    await f.controller.select(b.id, makeTheme(), 2);
    await f.controller.cancel(a.id);
    expect(f.read()?.closed).toBe(false);
  });
  test("failed restoration leaves the recovery journal open for a retry", async () => {
    const f = fixture();
    const s = await f.controller.begin();
    await f.controller.select(s.id, makeTheme(), 1);
    f.failRestore();
    await expect(f.controller.cancel(s.id)).rejects.toThrow("Restore failed");
    expect(f.read()?.closed).toBe(false);
  });
});

describe("theme metadata from isolated fixture folders", () => {
  test("corrupt entries and outside symlinks are isolated, and changed targets are refused", () => {
    const temp = mkdtempSync(join(tmpdir(), "theme-test-"));
    try {
      const installed = join(temp, "themes"),
        builtin = join(temp, "builtins");
      mkdirSync(join(installed, "demo"), { recursive: true });
      mkdirSync(builtin);
      const path = join(installed, "demo/theme.json");
      const value = { alfredtheme: { name: "Demo Night", credit: "Demo", window: { color: "invalid" } } };
      writeFileSync(path, JSON.stringify(value));
      mkdirSync(join(installed, "broken"));
      writeFileSync(join(installed, "broken/theme.json"), "{");
      const outside = join(temp, "outside");
      mkdirSync(outside);
      writeFileSync(join(outside, "theme.json"), JSON.stringify(value));
      symlinkSync(outside, join(installed, "escape"));
      const roots = { installed, builtin };
      const result = scan(roots);
      expect(result.themes).toHaveLength(1);
      expect(result.skipped).toBe(2);
      const target = result.themes[0]!;
      expect(target.palette.background).toBe("#202226");
      expect(search(result.themes, "night demo")).toHaveLength(1);
      validateTarget(target, roots);
      expect(() => validateTarget({ ...target, token: "Different Name" }, roots)).toThrow("changed");
      value.alfredtheme.name = "Changed";
      writeFileSync(path, JSON.stringify(value));
      expect(() => validateTarget(target, roots)).toThrow("changed");
      rmSync(join(installed, "demo"), { recursive: true });
      expect(() => validateTarget(target, roots)).toThrow("removed");
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
  test("a duplicate custom/built-in name cannot select an ambiguous built-in target", () => {
    const temp = mkdtempSync(join(tmpdir(), "theme-duplicate-"));
    try {
      const installed = join(temp, "themes"),
        builtin = join(temp, "builtins");
      mkdirSync(join(installed, "custom"), { recursive: true });
      mkdirSync(builtin);
      const raw = JSON.stringify({ alfredtheme: { name: "Same Name" } });
      writeFileSync(join(installed, "custom/theme.json"), raw);
      const path = join(builtin, "demo.alfredappearance");
      writeFileSync(path, raw);
      const target = readTheme(path, "builtin:demo.alfredappearance", "Built-in");
      expect(() => validateTarget(target, { installed, builtin })).toThrow("shares");
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
  test("forum search is restricted to the official forum and encodes user input", () => {
    const url = new URL(forumSearch('blue & "dark"'));
    expect(url.hostname).toBe("www.alfredforum.com");
    expect(url.searchParams.get("q")).toBe('blue & "dark"');
    expect(forumSearch("")).toBe("https://www.alfredforum.com/forum/4-themes/");
  });
  test("bundled trailing commas are accepted without altering quoted theme names", () => {
    const temp = mkdtempSync(join(tmpdir(), "theme-json-"));
    try {
      const path = join(temp, "demo.alfredappearance");
      writeFileSync(path, '{"alfredtheme":{"name":"Demo,}",},}');
      const theme = readTheme(path, "builtin:demo", "Built-in");
      expect(theme.name).toBe("Demo,}");
      expect(theme.token).toBe("Demo,}");
      writeFileSync(path, '{"alfredtheme":{"name":"Alfred 6",},}');
      expect(readTheme(path, "builtin:demo", "Built-in").id).toBe("theme.bundled.default");
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
});

test("native UI has asynchronous selection and quit handlers, arrow navigation and visible Back", () => {
  const root = toolWindow.window.root;
  expect(root.events.find((e: any) => e.triggers === "quit").action.async).toBe(true);
  const text = JSON.stringify(toolWindow);
  expect(text).toContain('"triggers":"changed"');
  expect(text).toContain('"selectnext"');
  expect(text).toContain('"selectprevious"');
  expect(text).toContain("Back  {var:back_label}");
  expect(text).not.toContain("webkitview");
});

test("concurrent handlers serialize and a failed operation releases its temporary lock", async () => {
  const temp = mkdtempSync(join(tmpdir(), "theme-lock-"));
  const file = join(temp, "preview.pid");
  const order: string[] = [];
  try {
    await Promise.all([
      locked(async () => {
        order.push("first start");
        await Bun.sleep(80);
        order.push("first end");
      }, file),
      locked(async () => {
        order.push("second start");
        await Bun.sleep(80);
        order.push("second end");
      }, file),
    ]);
    expect(order).toEqual(
      order[0] === "first start"
        ? ["first start", "first end", "second start", "second end"]
        : ["second start", "second end", "first start", "first end"],
    );
    await expect(
      locked(async () => {
        throw new Error("Fake failure");
      }, file),
    ).rejects.toThrow("Fake failure");
    expect(await locked(async () => "released", file)).toBe("released");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
