import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { keywords, scan, search, item } from "../src/catalog.ts";

const fixture = () => ({
  name: "Demo Tasks",
  description: "Search made-up tasks",
  bundleid: "test.tasks",
  variables: { legacy: "old" },
  userconfigurationconfig: [{ variable: "kw", config: { default: "tasks" } }],
  objects: [
    {
      uid: "A",
      type: "alfred.workflow.input.scriptfilter",
      config: { keyword: "{var:kw}", title: "Find tasks" },
    },
    {
      uid: "B",
      type: "alfred.workflow.input.keyword",
      config: { keyword: "{var:legacy}", text: "{const:alfred_workflow_name}", withspace: false },
    },
    { uid: "C", type: "alfred.workflow.trigger.hotkey", config: { keyword: "ignore" } },
  ],
});
describe("installed keyword extraction", () => {
  test("uses configured keyword overrides, legacy variables and workflow constants", () => {
    const entries = keywords(fixture(), { kw: "todo", unused_secret: "never copied" }, "/missing", "demo");
    expect(entries.map((e) => e.keyword)).toEqual(["todo", "old"]);
    expect(entries[1]?.action).toBe("Demo Tasks");
    expect(JSON.stringify(entries)).not.toContain("never copied");
  });
  test("does not expand unrelated preference values into display labels", () => {
    const info = fixture();
    info.objects[0]!.config.title = "Find {var:api_key}";
    expect(JSON.stringify(keywords(info, { api_key: "secret-fixture" }, "/missing", "demo"))).not.toContain(
      "secret-fixture",
    );
  });
  test("an explicitly empty keyword disables its input", () => {
    expect(keywords(fixture(), { kw: "" }, "/missing", "demo").map((e) => e.keyword)).toEqual(["old"]);
  });
  test("supports keyword, script, file and list filters; splits aliases without duplicates", () => {
    for (const type of ["keyword", "scriptfilter", "filefilter", "listfilter"]) {
      const info = {
        ...fixture(),
        objects: [{ uid: "x", type: `alfred.workflow.input.${type}`, config: { keyword: "abc||def||abc" } }],
      };
      expect(keywords(info, {}, "/missing", "demo").map((e) => e.keyword)).toEqual(["abc", "def"]);
    }
  });
  test("omits disabled workflows, disabled inputs, unresolved variables and cycles", () => {
    expect(keywords({ ...fixture(), disabled: true }, {}, "/missing", "demo")).toEqual([]);
    const info = fixture();
    info.objects[0]!.config.keyword = "{var:missing}";
    info.objects[1]!.config.keyword = "{var:legacy}";
    expect(keywords(info, { legacy: "{var:legacy}" }, "/missing", "demo")).toEqual([]);
    expect(
      keywords(
        { ...fixture(), objects: fixture().objects.map((o) => ({ ...o, disabled: true })) },
        {},
        "/missing",
        "demo",
      ),
    ).toEqual([]);
  });
  test("searches keyword, name, description and action with multiple case-insensitive words", () => {
    const entries = keywords(fixture(), {}, "/missing", "demo");
    expect(search(entries, "TASKS find").map((e) => e.keyword)).toEqual(["tasks"]);
    expect(search(entries, "made-up")).toHaveLength(2);
    expect(search(entries, "absent")).toHaveLength(0);
    expect(item(entries[0]!).arg).toBe("tasks ");
    expect(item(entries[1]!).arg).toBe("old");
  });
  test("keeps colliding keywords from separate workflows distinct", () => {
    const entries = [
      ...keywords(fixture(), {}, "/missing", "a"),
      ...keywords(fixture(), {}, "/missing", "b"),
    ];
    expect(new Set(entries.map((e) => e.uid)).size).toBe(4);
  });
});

test("scanner isolates a corrupt workflow and invalidates its cache on install, edit and removal", async () => {
  const root = mkdtempSync(join(tmpdir(), "keywords-test-"));
  const save = (uid: string, info: object, file = "info.plist") => {
    mkdirSync(join(root, uid), { recursive: true });
    const path = join(root, uid, file);
    writeFileSync(path, JSON.stringify(info));
    execFileSync("/usr/bin/plutil", ["-convert", "xml1", path]);
  };
  try {
    save("one", fixture());
    save("bad", {});
    writeFileSync(join(root, "bad/info.plist"), "broken");
    const first = await scan(root);
    expect(first.entries).toHaveLength(2);
    expect(first.skipped).toBe(1);
    expect(await scan(root, first)).toBe(first);
    save("one", { kw: "todo" }, "prefs.plist");
    const changed = await scan(root, first);
    expect(changed.entries.some((e) => e.keyword === "todo")).toBe(true);
    save("two", fixture());
    const installed = await scan(root, changed);
    expect(installed.entries).toHaveLength(4);
    rmSync(join(root, "two"), { recursive: true });
    expect((await scan(root, installed)).entries).toHaveLength(2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
