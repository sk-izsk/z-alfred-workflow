import { expect, test, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { emojis, search, variants, favorite, preferences, record, setTone, setLayout } from "../src/emoji.ts";
import { create, read, save } from "../src/state.ts";
const root = mkdtempSync(join(tmpdir(), "emoji-test-")),
  before = { ...process.env };
process.env.alfred_workflow_data = join(root, "data");
process.env.alfred_workflow_cache = join(root, "cache");
afterAll(() => {
  for (const k of ["alfred_workflow_data", "alfred_workflow_cache"]) {
    if (before[k] === undefined) delete process.env[k];
    else process.env[k] = before[k];
  }
  rmSync(root, { recursive: true, force: true });
});
test("offline catalog includes flags, joined sequences and tone variants", () => {
  expect(emojis.length).toBeGreaterThan(3900);
  expect(search("Bangladesh", "All")[0]?.emoji).toBe("🇧🇩");
  const thumb = emojis.find((e) => e.emoji === "👍")!;
  expect(variants(thumb).map((e) => e.emoji)).toContain("👍🏽");
  expect(search(":grinning_face:", "All").length).toBeGreaterThan(0);
});
test("favorite and recent IDs persist and duplicate use moves an item to the front", () => {
  const one = emojis[0]!.id,
    two = emojis[1]!.id;
  favorite(one);
  expect(search("", "Favorites")[0]?.id).toBe(one);
  record(one);
  record(two);
  record(one);
  expect(preferences().recent).toEqual([one, two]);
  favorite(one);
  expect(preferences().favorites).toEqual([]);
});
test("variants Back restores the exact category, query and selection", () => {
  const entry = emojis.find((e) => e.emoji === "👍")!,
    s = create("thumb", "");
  s.category = "All";
  s.selected = entry.id;
  save(s);
  const invoke = (cmd: string, ...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), cmd, s.id, ...args], {
        encoding: "utf8",
        env: process.env,
      }),
    );
  invoke("variants", entry.id);
  expect(read(s.id).parent).toBe(entry.id);
  invoke("back");
  expect(read(s.id).query).toBe("thumb");
  expect(read(s.id).selected).toBe(entry.id);
  const menu = JSON.stringify(invoke("menu", entry.id));
  expect(menu).toContain("Copy Emoji");
  expect(menu).not.toContain("Paste Emoji");
  expect(menu).not.toContain('"Back');
});

test("layout change preserves current search, category and selection", () => {
  const s = create("thumb", "");
  s.category = "People & Body";
  s.selected = emojis.find((e) => e.emoji === "👍")!.id;
  save(s);
  const action = JSON.parse(
    execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), "layout", s.id, "grid"], {
      encoding: "utf8",
      env: process.env,
    }),
  );
  expect(read(s.id)).toEqual(s);
  expect(preferences().layout).toBe("grid");
  expect(JSON.stringify(action)).toContain('"cols":12');
  expect(JSON.stringify(action)).toContain('"text":"People"');
  record(s.selected);
  expect(preferences().layout).toBe("grid");
});

test("reference grid has category tabs, six tone choices, no captions and selection footer", async () => {
  const { components, categories, tones } = await import("../ui/window.ts");
  const [header, body, footer] = components("", "grid");
  expect(categories.map(([name]) => name)).toEqual([
    "All",
    "Smileys",
    "People",
    "Animals",
    "Food",
    "Travel",
    "Activities",
    "Objects",
    "Symbols",
    "Flags",
  ]);
  expect(tones).toHaveLength(6);
  expect(body!.components[0].cols).toBe(12);
  expect(JSON.stringify(body)).not.toContain("rowTitle");
  expect(JSON.stringify(body)).not.toContain("rowDescription");
  expect(JSON.stringify(header)).toContain("magnifyingglass");
  expect(JSON.stringify(header)).not.toContain('"type":"picker"');
  expect(JSON.stringify(footer)).toContain("selectionGlyph");
  expect(JSON.stringify(footer)).toContain("Back  {var:back_label}");
});
test("tone selection changes families while favorites/recents retain exact picks", () => {
  const thumb = emojis.find((e) => e.emoji === "👍")!;
  const priorPreferences = preferences();
  setTone(3);
  expect(search("thumbs up", "People & Body").map((e) => e.emoji)).toContain("👍🏽");
  expect(search("thumbs up", "People & Body").map((e) => e.emoji)).not.toContain("👍");
  record(thumb.id);
  expect(search("", "Recent")[0]?.emoji).toBe("👍");
  expect(variants(thumb).length).toBeGreaterThan(5);
  expect(() => setTone(9)).toThrow();
  setTone(0);
  expect(search("thumbs up", "People & Body").map((e) => e.emoji)).toContain("👍");
  expect(preferences().favorites).toEqual(priorPreferences.favorites);
});
test("selection updates footer name, category buttons filter, and list remains available", () => {
  const s = create("", ""),
    first = emojis[0]!,
    second = emojis[1]!;
  setLayout("grid");
  const invoke = (cmd: string, ...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), cmd, s.id, ...args], {
        encoding: "utf8",
        env: process.env,
      }),
    );
  const populated = invoke("populate");
  expect(populated.update.ids.statusLabel.text).toBe(first.name);
  const chosen = invoke("select", second.id);
  expect(chosen.update.ids.statusLabel.text).toBe(second.name);
  expect(chosen.update.ids.selectionGlyph.text).toBe(second.emoji);
  const animals = invoke("category", "Animals & Nature");
  expect(
    animals.update.ids.items.data.src.every(
      (row: { uid: string }) => emojis.find((e) => e.id === row.uid)?.group === "Animals & Nature",
    ),
  ).toBe(true);
  expect(animals.update.ids.tab3.bordered).toBe(true);
  expect(animals.update.ids.tab0.bordered).toBe(false);
  expect(JSON.stringify(invoke("view-menu"))).toContain("List view");
  expect(JSON.stringify(invoke("layout", "list"))).toContain("rowTitle");
  expect(invoke("tone", "99")).toEqual({});
});

test("Return copies the chosen emoji and closes, including legacy paste settings", () => {
  const s = create("thumb", "");
  const entry = emojis.find((e) => e.emoji === "👍🏽")!;
  s.selected = emojis[0]!.id;
  save(s);
  const invoke = (command: string, primary?: string) => {
    const env = { ...process.env };
    delete env.primary_action;
    if (primary) env.primary_action = primary;
    return JSON.parse(
      execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), command, s.id, entry.id], {
        encoding: "utf8",
        env,
      }),
    );
  };
  const result = invoke("open");
  expect(result.copy).toEqual({ type: "text", src: entry.emoji });
  expect(result.finish.variables.emoji_out).toBe("copied");
  expect(invoke("copy").finish).toBeUndefined();
  expect(invoke("open", "copy").finish.variables.emoji_out).toBe("copied");
  expect(invoke("open", "paste").finish.variables.emoji_out).toBe("copied");
  expect(invoke("paste", "copy").finish.variables.emoji_out).toBe("copied");
});
