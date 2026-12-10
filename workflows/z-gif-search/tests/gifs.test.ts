import { afterAll, expect, test, mock } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
// Keep all tests independent of the user's actual Keychain and GIPHY account.
mock.module("../../../shared/keychain.ts", () => ({
  keychain: () => ({
    read: () => "",
    migrate: () => undefined,
    save: () => undefined,
    remove: () => undefined,
  }),
}));
const { normalize, validURL, bounded, preferences, savePreferences, remember, search } =
  await import("../src/gifs.ts");
const { create, read, save } = await import("../src/state.ts");
const { components } = await import("../ui/window.ts");
import { launchInput } from "../src/navigation.ts";
const root = mkdtempSync(join(tmpdir(), "gif-tests-"));
const before = { ...process.env };
process.env.alfred_workflow_cache = join(root, "cache");
process.env.alfred_workflow_data = join(root, "data");
afterAll(() => {
  process.env = before;
  rmSync(root, { recursive: true, force: true });
});
const raw = {
  data: [
    {
      id: "abc",
      title: "Hello",
      url: "https://giphy.com/gifs/abc",
      images: {
        original: { url: "https://media.giphy.com/media/abc/giphy.gif" },
        fixed_width: { url: "https://media.giphy.com/media/abc/200w.gif" },
      },
    },
  ],
};
test("provider mapping only accepts trusted HTTPS media", () => {
  const rows = normalize(raw, "giphy");
  expect(rows).toHaveLength(1);
  expect(rows[0]!.id).toBe("giphy:abc");
  expect(validURL("https://giphy.com.evil.test/x.gif")).toBe("");
  expect(validURL("http://giphy.com/x.gif")).toBe("");
  expect(validURL("https://a:b@giphy.com/x.gif")).toBe("");
  expect(
    normalize(
      { data: [{ ...raw.data[0], images: { original: { url: "file:///etc/passwd" } } }] },
      "giphy",
    ),
  ).toHaveLength(0);
});
test("favorites, recents and layout persist without losing one another", () => {
  const e = normalize(raw, "giphy")[0]!;
  const p = preferences();
  p.layout = "list";
  savePreferences(p);
  remember(e, true);
  remember(e);
  remember(e);
  expect(preferences().favorites).toHaveLength(1);
  expect(preferences().recent).toHaveLength(1);
  expect(preferences().layout).toBe("list");
  remember(e, true);
  expect(preferences().favorites).toHaveLength(0);
});
test("list/grid keep provider controls beside each other and session state intact", () => {
  const s = create("hello", "");
  s.rows = normalize(raw, "giphy");
  s.selected = s.rows[0]!.id;
  save(s);
  expect(components(s, "grid")[1]!.components[0].cols).toBe(4);
  expect(components(s, "list")[1]!.components[0].cols).toBe(1);
  expect(components(s, "grid")[0]!.components[1].components.map((x: any) => x.id)).toEqual([
    "source",
    "layoutPicker",
  ]);
  expect(read(s.id)).toEqual(s);
  expect(
    launchInput(
      "swiss:v1:" +
        Buffer.from(JSON.stringify({ query: "hello", returnTo: s.id })).toString("base64url"),
    ).returnTo,
  ).toBe(s.id);
});
test("response size is bounded even without content length; direct API requires own key", async () => {
  await expect(bounded(new Response("123456"), 5)).rejects.toThrow("too large");
  await expect(search("test", "direct", 0, true)).rejects.toThrow("API key");
});

test("Return copies the selected GIF format and closes without automatic paste", () => {
  const s = create("hello", "");
  const e = normalize(raw, "giphy")[0]!;
  s.rows = [e];
  s.selected = e.id;
  save(s);
  const file = join(root, "cache", `${createHash("sha256").update(e.url).digest("hex")}.gif`);
  writeFileSync(file, "GIF89a"); // A local fixture: no download, clipboard or paste is performed.
  const invoke = (command: string, primary?: string, selected = e.id) => {
    const env = { ...process.env };
    delete env.primary_action;
    if (primary) env.primary_action = primary;
    return JSON.parse(
      execFileSync(
        process.execPath,
        [join(import.meta.dir, "../src/main.ts"), command, s.id, selected],
        { encoding: "utf8", env },
      ),
    );
  };
  const result = invoke("open");
  expect(result.copy).toEqual({ type: "file", src: [file] });
  expect(result.finish.variables.gifsearch_out).toBe("copied");
  expect(invoke("copyfile").finish).toBeUndefined();
  expect(invoke("open", "copyfile").finish.variables.gifsearch_out).toBe("copied");
  expect(invoke("open", "pastefile").finish.variables.gifsearch_out).toBe("copied");
  expect(invoke("open", "link").copy.src).toBe(e.url);
  expect(invoke("open", "link").finish.variables.gifsearch_out).toBe("copied");
  expect(invoke("open", "markdown").finish.variables.gifsearch_out).toBe("copied");
  const invalid = invoke("open", undefined, "changed-or-missing");
  expect(invalid.copy).toBeUndefined();
  expect(invalid.finish).toBeUndefined();
});
