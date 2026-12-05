import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { spellingSuggestions } from "../src/spelling.ts";
import { begin, create, read, save } from "../src/state.ts";
import { components, render } from "../ui/window.ts";
const cache = mkdtempSync(join(tmpdir(), "dict-spelling-tests-"));
const previous = process.env.alfred_workflow_cache;
process.env.alfred_workflow_cache = cache;
afterAll(() => {
  if (previous === undefined) delete process.env.alfred_workflow_cache;
  else process.env.alfred_workflow_cache = previous;
  rmSync(cache, { recursive: true, force: true });
});
const invoke = (id: string, ticket: string, word: string) =>
  JSON.parse(
    execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), "correct", id, ticket, word], {
      encoding: "utf8",
      env: { ...process.env, alfred_workflow_cache: cache, use_clipboard: "0" },
    }),
  );
test("local spelling guesses are validated, deduplicated and capped", async () => {
  expect(
    await spellingSuggestions("brigt", async () => [
      "brigt",
      "bright",
      "BRIGHT",
      null,
      "https://example.test",
      "bad; command",
      "x".repeat(25),
      "brig",
      "brigs",
      "brit",
      "fifth",
      "sixth",
    ]),
  ).toEqual(["bright", "brig", "brigs", "brit", "fifth"]);
  expect(await spellingSuggestions("brigt", async () => ({ error: "bad" }))).toEqual([]);
  expect(
    await spellingSuggestions("brigt", async () => {
      throw Error("unavailable");
    }),
  ).toEqual([]);
  let calls = 0;
  await expect(
    spellingSuggestions("https://invalid", async () => {
      calls++;
      return [];
    }),
  ).rejects.toThrow();
  expect(
    await spellingSuggestions("", async () => {
      calls++;
      return [];
    }),
  ).toEqual([]);
  expect(calls).toBe(0);
});
test("suggestions use a separate row below the search field without replacing the query or footer", () => {
  const s = create();
  begin(s, "brigt", 1);
  s.loading = false;
  s.spelling = ["bright", "brig"];
  save(s);
  const ui = components("brigt");
  expect(ui[0]!.components.some((v: { id?: string }) => v.id === "spellingRow")).toBe(true);
  const result = render(s).update.ids;
  expect(ui[0]!.components[0].constraints.region).toBe("top");
  expect(ui[0]!.components[1].constraints.region).toBe("bottom");
  expect(result.spellingRow.components[0].constraints.region).toBe("left");
  expect(result.query).toBeUndefined();
  expect(result.spellingRow.components[0].components.slice(1).map((v: { text: string }) => v.text)).toEqual([
    "bright",
    "brig",
  ]);
  expect(result.spellingRow.components[0].components[1].events[0].action.args.slice(-2)).toEqual([
    s.ticket,
    "bright",
  ]);
  s.loading = true;
  expect(render(s).update.ids.spellingRow.components).toEqual([]);
  begin(s, "new word", 2);
  expect(s.spelling).toEqual([]);
});
test("a correction must belong to the current query before replacing it", () => {
  const s = create();
  begin(s, "brigt", 1);
  s.loading = false;
  s.spelling = ["bright", "brig"];
  save(s);
  expect(invoke(s.id, "stale ticket", "bright")).toEqual({});
  expect(invoke(s.id, s.ticket, "unlisted")).toEqual({});
  expect(read(s.id).query).toBe("brigt");
  const result = invoke(s.id, s.ticket, "bright");
  expect(result.update.ids.query.text).toBe("bright");
  expect(result.pulse.args[0]).toBe("lookup");
  expect(read(s.id).spelling).toEqual([]);
  expect(read(s.id).section).toBe("meaning");
  expect(invoke(s.id, s.ticket, "brig")).toEqual({});
  expect(read(s.id).query).toBe("bright");
});
