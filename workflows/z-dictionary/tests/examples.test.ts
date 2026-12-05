import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { grammar } from "../src/grammar.ts";
import { additionalExamples, fetchExamples, parseSentences } from "../src/examples.ts";
import type { Entry } from "../src/api.ts";
import { begin, create, read, save } from "../src/state.ts";
import { render, sectionText, visibleSections } from "../ui/window.ts";
import { execFileSync } from "node:child_process";
const cache = mkdtempSync(join(tmpdir(), "dict-usage-tests-"));
const env = { ...process.env, alfred_workflow_cache: cache, use_clipboard: "0" };
const oldCache = process.env.alfred_workflow_cache;
process.env.alfred_workflow_cache = cache;
afterAll(() => {
  if (oldCache === undefined) delete process.env.alfred_workflow_cache;
  else process.env.alfred_workflow_cache = oldCache;
  rmSync(cache, { recursive: true, force: true });
});
const entry = (word = "walk", part = "verb"): Entry => ({
  word,
  phonetic: "",
  senses: [{ part, definition: "Move on foot.", example: "I walk to school." }],
  synonyms: [],
  antonyms: [],
  related: [],
  licenses: [],
  at: Date.now(),
  notice: "",
});
const sentence = (text: string, id = 1) => ({
  id,
  text,
  owner: "Sample contributor",
  license: "CC BY 2.0 FR",
  lang: "eng",
  is_unapproved: false,
});
const invoke = (command: string, id: string, value: string) =>
  JSON.parse(
    execFileSync(process.execPath, [join(import.meta.dir, "../src/main.ts"), command, id, value], {
      encoding: "utf8",
      env,
    }),
  );
test("tense tab is absent for empty entries, nouns, adjectives and unsupported phrases", () => {
  const s = create();
  for (const e of [undefined, entry("petrichor", "noun"), entry("bright", "adjective"), entry("take off")]) {
    s.entry = e;
    expect(visibleSections(s).map((v) => v.id)).not.toContain("tenses");
    expect(JSON.stringify(render(s))).not.toContain("Tenses & forms");
  }
  s.entry = { ...entry("nounword"), nativeText: "word | pronunciation | noun a word referring to a verb" };
  expect(grammar(s.entry)).toBeUndefined();
});
test("regular and irregular forms are local; native irregular forms override rules", () => {
  expect(grammar(entry())?.forms).toContainEqual({ label: "Past", text: "walked" });
  expect(grammar(entry("write"))?.forms).toContainEqual({ label: "Past participle", text: "written" });
  const run = {
    ...entry("run"),
    nativeText:
      "run | pronunciation | verb (runs) (, running) (past; ran) (past participle; run) 1 move quickly: I run daily.",
  };
  expect(grammar(run)?.forms).toContainEqual({ label: "Past participle", text: "run" });
  const lie = {
    ...entry("lie"),
    nativeText:
      "lie | pronunciation | verb (lies) (, lying) (past; lay) (past participle; lain) 1 recline: She lies there.",
  };
  expect(grammar(lie)?.forms).toContainEqual({ label: "Past", text: "lay" });
  expect(
    grammar({
      ...entry("work"),
      nativeText: "work | pronunciation | noun a task. verb (works) (, working) do a task.",
    })?.base,
  ).toBe("work");
  expect(grammar({ ...entry("went"), nativeText: "went | pronunciation | past of go" })?.base).toBe("go");
});
test("Examples excludes meaning sentences and deduplicates punctuation and case", () => {
  const e = entry();
  e.moreExamples = {
    sentences: [
      sentence("I walk to school!"),
      sentence("We walked home yesterday.", 2),
      sentence("WE WALKED HOME YESTERDAY!", 3),
    ],
    at: Date.now(),
    notice: "",
  };
  expect(additionalExamples(e).map((v) => v.text)).toEqual(["We walked home yesterday."]);
  const s = create();
  s.entry = e;
  s.section = "tenses";
  expect(sectionText(s)).toContain("walked");
  expect(sectionText(s)).toContain("We walked home yesterday");
  expect(sectionText(s)).toContain("Tatoeba #2");
});
test("native extraction gathers extra sentences beyond the concise meaning excerpts", () => {
  const e = {
    ...entry(),
    nativeText:
      "walk | pronunciation | verb (walks) (, walking) (past; walked) 1 move: I walk daily. | They walk home. • stroll: We walk by the lake. | Walk with me.",
  };
  expect(additionalExamples(e).map((v) => v.text)).toEqual(["They walk home.", "Walk with me."]);
});
test("corpus parser rejects unlicensed, unrelated, unapproved and malformed sentences", () => {
  expect(() => parseSentences([], ["walk"])).toThrow();
  expect(
    parseSentences(
      {
        data: [
          sentence("Walk with me."),
          sentence("Talk with me.", 2),
          { ...sentence("walk", 3), license: "PROBLEM" },
          { ...sentence("walk", 4), is_unapproved: true },
          { ...sentence("walk", 5), id: -1 },
          { ...sentence("walk", 6), owner: null },
        ],
      },
      ["walk"],
    ),
  ).toHaveLength(1);
});
test("example requests are bounded, cover inflections, cache successes and retain partial data", async () => {
  const urls: URL[] = [];
  const fetcher = async (url: URL) => {
    urls.push(url);
    return Response.json({ data: [sentence("We walked home yesterday.", 10)] });
  };
  const first = await fetchExamples(entry(), true, fetcher);
  expect(first.sentences).toHaveLength(1);
  expect(urls.length).toBeLessThanOrEqual(5);
  expect(urls.some((u) => u.searchParams.get("q") === '"walked"')).toBe(true);
  expect(
    urls.every((u) => u.hostname === "api.tatoeba.org" && u.searchParams.get("is_unapproved") === "no"),
  ).toBe(true);
  const count = urls.length;
  await fetchExamples(entry(), false, fetcher);
  expect(urls).toHaveLength(count);
  const offline = await fetchExamples(entry(), true, async () => {
    throw Error("offline");
  });
  expect(offline.sentences).toHaveLength(1);
  expect(offline.notice).toContain("unavailable");
});
test("live section selection hides invalid tense targets, schedules examples and rejects stale responses", () => {
  const s = create();
  begin(s, "walk", 1);
  s.entry = entry();
  s.loading = false;
  save(s);
  const result = invoke("select", s.id, "tenses");
  expect(result.pulse.args[0]).toBe("examples");
  expect(read(s.id).section).toBe("tenses");
  const old = s.ticket;
  const next = read(s.id);
  begin(next, "petrichor", 2);
  next.entry = entry("petrichor", "noun");
  save(next);
  expect(invoke("examples", s.id, old)).toEqual({});
  expect(invoke("select", s.id, "tenses")).toEqual({});
});

test("one failed form does not discard other sentences or cache a partial absence", async () => {
  const e = entry("write");
  let calls = 0;
  const result = await fetchExamples(e, true, async (url) => {
    calls++;
    if (url.searchParams.get("q") === '"wrote"') throw Error("offline");
    return Response.json({ data: [sentence("They write letters every week.", 22)] });
  });
  expect(result.sentences).toHaveLength(1);
  expect(result.notice).toContain("unavailable");
  const initial = calls;
  await fetchExamples(e, false, async () => {
    calls++;
    return Response.json({ data: [] });
  });
  expect(calls).toBeGreaterThan(initial);
});
