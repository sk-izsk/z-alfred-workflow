import { afterAll, expect, test } from "bun:test";
import type { Fetcher } from "../src/api.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { definitions, normalize, parseEntry, requestJSON, suggestions } from "../src/api.ts";
import { lookupWord } from "../src/lookup.ts";
import { begin, create, current, read, save } from "../src/state.ts";
import { launchInput } from "../src/navigation.ts";
import { components, render, sectionText } from "../ui/window.ts";
const directory = mkdtempSync(join(tmpdir(), "dictionary-tests-"));
const previous = { ...process.env };
process.env.alfred_workflow_cache = directory;
process.env.alfred_workflow_data = directory;
process.env.use_clipboard = "0";
afterAll(() => {
  for (const key of ["alfred_workflow_cache", "alfred_workflow_data", "use_clipboard"]) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
  rmSync(directory, { recursive: true, force: true });
});
const fixture = [
  {
    phonetic: "/braɪt/",
    license: { name: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/" },
    meanings: [
      {
        partOfSpeech: "adjective",
        synonyms: ["radiant", "luminous", "Radiant"],
        antonyms: ["dim"],
        definitions: [
          {
            definition: "Full of light.",
            example: "A bright lamp lit the desk.",
            synonyms: ["shining", "bright"],
            antonyms: ["dark"],
          },
          { definition: "Quick to understand." },
        ],
      },
    ],
  },
];
const entry = () => parseEntry(fixture, "bright");
const invoke = (command: string, id = "", ...args: string[]) =>
  JSON.parse(
    execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), command, id, ...args], {
      encoding: "utf8",
      env: process.env,
    }),
  );
test("input is bounded and rejected before any provider call", async () => {
  expect(normalize("  good   morning ")).toBe("good morning");
  for (const word of ["x".repeat(101), "https://example.com", "bad; rm -rf", "![](https://bad)"])
    expect(() => normalize(word)).toThrow();
  let calls = 0;
  await expect(
    definitions("!".repeat(3), false, (async () => {
      calls++;
      return Response.json([]);
    }) as Fetcher),
  ).rejects.toThrow();
  expect(calls).toBe(0);
});
test("native hits take priority with no network request; native misses fall back", async () => {
  let calls = 0;
  const fallback = async () => {
    calls++;
    return entry();
  };
  const native = await lookupWord(
    "bright",
    false,
    true,
    async () => "A native entry with an inline example.",
    fallback,
  );
  expect(native.nativeText).toContain("native entry");
  expect(calls).toBe(0);
  expect((await lookupWord("bright", false, true, async () => "", fallback)).senses).toHaveLength(2);
  expect(calls).toBe(1);
  await expect(lookupWord("bright", false, false, async () => "", fallback)).rejects.toThrow("disabled");
  await expect(
    lookupWord(
      "bright",
      false,
      false,
      async () => {
        throw Error("Unavailable");
      },
      fallback,
    ),
  ).rejects.toThrow("disabled");
  expect(calls).toBe(1);
});
test("parser keeps examples and distinct lexical relationships without inventing data", () => {
  const result = entry();
  expect(result.synonyms).toEqual(["radiant", "luminous", "shining"]);
  expect(result.antonyms).toEqual(["dim", "dark"]);
  expect(result.related).toEqual([]);
  expect(result.senses[1]?.example).toBe("");
  expect(result.licenses[0]?.name).toContain("CC");
  expect(() => parseEntry({ message: "error" }, "x")).toThrow();
  expect(() => parseEntry([{ meanings: [] }], "x")).toThrow();
});
const get = (response: Response) =>
  requestJSON(new URL("https://example.test"), (async () => response) as Fetcher);
test("bounded JSON requests reject oversized, malformed and failed responses", async () => {
  expect(await get(new Response("", { status: 404 }))).toBeNull();
  await expect(get(new Response("oops"))).rejects.toThrow("invalid JSON");
  await expect(get(new Response("", { status: 429 }))).rejects.toThrow("rate limit");
  await expect(get(new Response("{}", { headers: { "content-length": "1000001" } }))).rejects.toThrow(
    "too large",
  );
  await expect(get(new Response("x".repeat(1_000_001)))).rejects.toThrow("too large");
});
test("definitions cache avoids repeat network calls and marks stale fallback", async () => {
  let calls = 0;
  const fetcher = (async () => {
    calls++;
    return Response.json(fixture);
  }) as Fetcher;
  await definitions("bright", false, fetcher);
  await definitions("bright", false, fetcher);
  expect(calls).toBe(1);
  const stale = await definitions("bright", true, (async () => {
    throw Error("offline");
  }) as Fetcher);
  expect(stale.notice).toContain("Cached definition");
  expect(stale.senses).toHaveLength(2);
});
test("suggestions preserve partial success and never label related words as synonyms", async () => {
  const urls: string[] = [];
  const result = await suggestions("lively", true, (async (input: URL) => {
    const url = new URL(String(input));
    urls.push(String(url));
    if (url.searchParams.has("rel_ant")) return new Response("", { status: 503 });
    return Response.json([{ word: url.searchParams.has("rel_syn") ? "animated" : "energy" }]);
  }) as Fetcher);
  expect(result.synonyms).toEqual(["animated"]);
  expect(result.related).toEqual(["energy"]);
  expect(result.antonyms).toEqual([]);
  expect(result.notice).toContain("unavailable");
  expect(urls).toHaveLength(3);
});
test("an older request cannot replace a newer word, and stale CLI handlers do no work", () => {
  const s = create();
  begin(s, "bright", 1);
  const ticket = s.ticket;
  begin(s, "quiet", 2);
  expect(current(s, ticket)).toBe(false);
  expect(begin(s, "old query", 1)).toBe(false);
  expect(invoke("lookup", s.id, ticket)).toEqual({});
  expect(invoke("related", s.id, ticket)).toEqual({});
  expect(read(s.id).query).toBe("quiet");
});
test("launch uses typed text, preserves search focus and returns to the validated Swiss parent", () => {
  const returnTo = "12345678-1234-1234-1234-123456789abc";
  const raw = "swiss:v1:" + Buffer.from(JSON.stringify({ query: "bright", returnTo })).toString("base64url");
  expect(launchInput(raw)).toEqual({ query: "bright", returnTo });
  const s = create(returnTo);
  begin(s, "bright", 1);
  s.entry = entry();
  save(s);
  expect(invoke("back", s.id).finish.variables).toEqual({ dict_out: "back", swiss_return: returnTo });
  const query = invoke("query", s.id, "quiet");
  expect(query.update.ids).not.toHaveProperty("root");
  expect(query.update.ids).not.toHaveProperty("query");
  const invalid = invoke("query", s.id, "https://invalid");
  expect(read(s.id).entry).toBeUndefined();
  expect(invalid.update.ids.statusLabel.text).toContain("word or short phrase");
});
test("native meanings stay offline while a missing thesaurus section requests fallback", () => {
  const s = create();
  begin(s, "bright", 1);
  s.entry = { ...entry(), nativeText: "A native definition." };
  s.loading = false;
  s.notice = "";
  save(s);
  const meaning = invoke("populate", s.id);
  expect(meaning.pulse).toBeUndefined();
  expect(JSON.stringify(meaning)).toContain("Apple");
  const antonyms = invoke("select", s.id, "antonyms");
  expect(antonyms.pulse.args[0]).toBe("related");
  expect(antonyms.update.ids.definition.text).toContain("dim");
});
test("empty and provider-derived text are safe, and native output has no remote images", () => {
  const s = create();
  expect(invoke("open", s.id)).toEqual({});
  s.entry = entry();
  s.entry.senses[0]!.definition = "![x](https://invalid/img.png)";
  s.query = "bright";
  expect(sectionText(s)).toContain("\\!\\[x\\]");
  s.section = "examples";
  expect(sectionText(s)).not.toContain("bright lamp");
  expect(sectionText(s)).toContain("No additional usage examples");
  s.entry.senses = [];
  expect(sectionText(s)).toContain("No additional usage examples");
  const serialized = JSON.stringify(components());
  expect(serialized).toContain("markdownarea");
  expect(serialized).not.toContain("webkitview");
  expect(serialized).toContain("Back  {var:back_label}");
  expect(render(s).update.ids).not.toHaveProperty("query");
});

test("native reading view shows only a few verbatim meanings/examples", async () => {
  const { nativeExcerpts, shortText } = await import("../src/excerpts.ts");
  const raw =
    "bright | sample | adjective 1 full of light: A lamp lit the room. • quick to learn: The student solved it. 2 vivid in colour: Her coat stood out. 3 cheerful: He smiled. ORIGIN unrelated historical information";
  const result = nativeExcerpts(raw);
  expect(result.meanings).toHaveLength(3);
  expect(result.examples).toHaveLength(3);
  expect(result.meanings[0]).toBe("full of light");
  expect(result.examples[0]).toBe("A lamp lit the room.");
  expect(JSON.stringify(result)).not.toContain("historical");
  expect(shortText("word ".repeat(100)).length).toBeLessThanOrEqual(261);
  const s = create();
  s.query = "bright";
  s.entry = { ...entry(), nativeText: raw };
  expect(sectionText(s)).not.toContain("historical");
  expect(sectionText(s)).not.toContain("https://");
});

test("live tab handlers change the right pane for every section", () => {
  const s = create();
  begin(s, "bright", 1);
  s.entry = entry();
  s.entry.related = ["sunlight"];
  s.entry.moreExamples = { sentences: [], at: Date.now(), notice: "" };
  s.entry.suggestionsLoaded = true;
  s.loading = false;
  save(s);
  for (const [section, expected] of [
    ["examples", "No additional usage examples"],
    ["synonyms", "radiant"],
    ["antonyms", "dim"],
    ["related", "sunlight"],
    ["meaning", "Full of light"],
  ] as const) {
    const result = invoke("select", s.id, section!);
    expect(result.update.ids.definition.text).toContain(expected!);
    expect(read(s.id).section).toBe(section!);
  }
});
