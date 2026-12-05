import { dashboard, type Json } from "../../../shared/dashboard.ts";
import { grammar } from "../src/grammar.ts";
import { additionalExamples } from "../src/examples.ts";
import { nativeExcerpts, shortText } from "../src/excerpts.ts";
import type { State, Section } from "../src/state.ts";
const ui = dashboard({
  bundle: "com.izsk.dictionary",
  cli: "dict",
  title: "Dictionary",
  placeholder: "Look up a word…",
  details: true,
  primary: "Copy Section",
});
export const run = ui.run;
export const toolWindow = ui.window;
export const sections: { id: Section; name: string; icon: string }[] = [
  { id: "meaning", name: "Meaning & usage", icon: "book" },
  { id: "synonyms", name: "Synonyms", icon: "equal" },
  { id: "antonyms", name: "Antonyms", icon: "arrow.left.arrow.right" },
  { id: "related", name: "Similar words", icon: "text.word.spacing" },
  { id: "examples", name: "Examples", icon: "text.quote" },
  { id: "tenses", name: "Tenses & forms", icon: "clock.arrow.circlepath" },
];
export const visibleSections = (s: State) => sections.filter((v) => v.id !== "tenses" || !!grammar(s.entry));
export const components = (query = ""): Json[] => {
  const parts = ui.components(query);
  parts[0]!.components[0].events[1].action = run("query", ["{value:self.text}"]);
  parts[0]!.components[0].constraints = { region: "top" };
  parts[0]!.spacing = 8;
  parts[0]!.components.push({
    id: "spellingRow",
    type: "view",
    layout: "border",
    constraints: { region: "bottom" },
    components: [],
  });
  const body = parts[1]!;
  body.components[0].constraints.size.width = 220;
  body.components[0].cell.height = 54;
  body.components[1] = {
    type: "view",
    layout: "border",
    padding: 12,
    constraints: { region: "centre" },
    components: [
      {
        id: "definition",
        type: "markdownarea",
        text: "Look up a word to get started.",
        background: null,
        paragraphspacing: 8,
        constraints: { region: "centre", size: { width: 400, height: 320 } },
        behaviour: { mode: "replace", scroll: "start" },
      },
    ],
  };
  parts[2]!.components[1].components[1].shortcut = "⌘⇧C";
  return parts;
};
const sentenceMarkdown = (v: import("../src/examples.ts").Sentence): string =>
  "- " +
  md(v.text) +
  (v.id
    ? "\n\n  [Tatoeba #" +
      v.id +
      "](https://tatoeba.org/en/sentences/show/" +
      v.id +
      ") · " +
      md(v.owner) +
      " · " +
      md(v.license)
    : "");
const md = (value: string): string => value.replace(/[\\\x60*_[\]{}()<>#!|]/g, "\\$&");
export const sectionText = (s: State): string => {
  const e = s.entry;
  if (!e) return "# Dictionary\n\n" + md(s.notice);
  const title = "# " + md(e.word);
  if (s.section === "meaning") {
    const meanings = e.nativeText
      ? nativeExcerpts(e.nativeText).senses
      : e.senses
          .slice(0, 3)
          .map((v) => ({ meaning: shortText(v.definition), example: shortText(v.example) }));
    return (
      title +
      "\n\n" +
      (meanings.length
        ? meanings
            .map(
              (v, i) =>
                "**" +
                (i + 1) +
                ".** " +
                md(v.meaning) +
                (v.example ? "\n\n*Example:* " + md(v.example) : ""),
            )
            .join("\n\n")
        : "No meaning found.")
    );
  }
  if (s.section === "tenses") {
    const g = grammar(e);
    if (!g) return title;
    const examples = additionalExamples(e, 50);
    const used = new Set<string>();
    return (
      title +
      "\n\n" +
      g.forms.map((v) => "- **" + md(v.label) + ":** " + md(v.text)).join("\n") +
      "\n\n" +
      g.forms
        .flatMap((v) => {
          const sentence = examples.find(
            (x) =>
              !used.has(x.text) &&
              (" " + x.text.toLowerCase().replace(/[^a-z' ]/g, " ") + " ").includes(" " + v.text + " "),
          );
          if (!sentence) return [];
          used.add(sentence.text);
          return ["**Using “" + md(v.text) + "”**\n\n" + sentenceMarkdown(sentence)];
        })
        .join("\n\n") +
      "\n\n*Forms are grammar guidance; meaning and dialect can affect usage.*"
    );
  }
  if (s.section === "examples") {
    const examples = additionalExamples(e);
    return (
      title +
      "\n\n" +
      (examples.length
        ? examples.map(sentenceMarkdown).join("\n\n")
        : s.examplesLoading
          ? "Finding more examples…"
          : "No additional usage examples found beyond Meaning & usage.") +
      (s.examplesLoading && examples.length ? "\n\nFinding more examples…" : "")
    );
  }
  const name = sections.find((v) => v.id === s.section)!.name;
  return (
    title +
    "\n\n" +
    (e[s.section].length
      ? e[s.section].slice(0, 20).map(md).join(" · ")
      : s.loading
        ? "Finding " + name.toLowerCase() + "…"
        : "No " + name.toLowerCase() + " found.")
  );
};
const description = (s: State, section: Section): string => {
  if (section === "tenses") return "Verb forms & usage";
  if (section === "examples")
    return s.examplesLoading
      ? "Finding examples…"
      : s.entry
        ? additionalExamples(s.entry).length || s.entry.moreExamples
          ? additionalExamples(s.entry).length + " more examples"
          : "Open for more examples"
        : "Usage examples";
  if (!s.entry) return "English dictionary";
  if (section === "meaning")
    return (
      (s.entry.nativeText ? nativeExcerpts(s.entry.nativeText).meanings.length : s.entry.senses.length) +
      " meanings"
    );
  if (s.entry.nativeText && !s.entry.suggestionsLoaded && !s.loading) return "Open for suggestions";
  return s.loading ? "Finding suggestions…" : s.entry[section].length + " results";
};
export const render = (s: State): Json => ({
  update: {
    relayout: true,
    ids: {
      items: {
        select: visibleSections(s).some((v) => v.id === s.section) ? s.section : "meaning",
        placeholder: "Choose a section",
        data: {
          src: visibleSections(s).map((v) => ({
            uid: v.id,
            "rowTitle.text": v.name,
            "rowDescription.text": description(s, v.id),
            "rowIcon.image.type": "symbol",
            "rowIcon.image.src": v.icon,
          })),
        },
      },
      spellingRow: {
        components:
          s.spelling?.length && !s.entry && !s.loading
            ? [
                {
                  type: "view",
                  layout: "inline",
                  spacing: 6,
                  constraints: { region: "left" },
                  components: [
                    {
                      type: "view",
                      layout: "border",
                      constraints: { size: { width: 28, height: 26 } },
                      components: [
                        {
                          type: "label",
                          text: "Try:",
                          font: { size: 12 },
                          colour: "secondaryLabelColor",
                          constraints: { region: "centre", position: "centre", size: { height: 16 } },
                        },
                      ],
                    },
                    ...s.spelling.slice(0, 5).map((word) => ({
                      type: "button",
                      text: word,
                      tooltip: "Look up " + word,
                      font: { size: 12 },
                      constraints: {
                        size: { width: Math.min(94, Math.max(48, word.length * 7 + 16)), height: 26 },
                      },
                      events: [{ triggers: "actioned", action: run("correct", [s.ticket, word]) }],
                    })),
                  ],
                },
              ]
            : [],
      },
      definition: { text: sectionText(s) },
      statusLabel: {
        text:
          s.notice ||
          (s.loading
            ? "Finding word suggestions…"
            : s.entry?.nativeText
              ? s.entry.suggestionsLoaded
                ? "Apple Dictionary · Datamuse suggestions"
                : "Apple Dictionary · local"
              : "Free Dictionary API · Datamuse"),
        tooltip: s.notice,
        colour: "secondaryLabelColor",
      },
    },
  },
});
