import { dashboard, type Json } from "../../../shared/dashboard.ts";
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
];
export const components = (query = ""): Json[] => {
  const parts = ui.components(query);
  parts[0]!.components[0].events[1].action = run("query", ["{value:self.text}"]);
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
  if (s.section === "examples") {
    const examples = e.nativeText
      ? nativeExcerpts(e.nativeText).examples
      : e.senses
          .filter((v) => v.example)
          .slice(0, 3)
          .map((v) => shortText(v.example));
    return (
      title +
      "\n\n" +
      (examples.length
        ? examples.map((v) => "- " + md(v)).join("\n\n")
        : "No usage examples supplied for this word.")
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
export const render = (s: State): Json => ({
  update: {
    relayout: true,
    ids: {
      items: {
        select: s.section,
        placeholder: "Choose a section",
        data: {
          src: sections.map((v) => ({
            uid: v.id,
            "rowTitle.text": v.name,
            "rowDescription.text":
              s.entry?.nativeText && v.id === "meaning"
                ? String(nativeExcerpts(s.entry.nativeText).meanings.length) + " meanings"
                : s.entry?.nativeText && v.id === "examples"
                  ? String(nativeExcerpts(s.entry.nativeText).examples.length) + " examples"
                  : s.entry?.nativeText &&
                      !s.entry.suggestionsLoaded &&
                      ["synonyms", "antonyms", "related"].includes(v.id) &&
                      !s.loading
                    ? "Open for suggestions"
                    : s.loading && !["meaning", "examples"].includes(v.id)
                      ? "Finding suggestions…"
                      : s.entry
                        ? String(
                            v.id === "meaning"
                              ? s.entry.senses.length
                              : v.id === "examples"
                                ? s.entry.senses.filter((d) => d.example).length
                                : s.entry[v.id].length,
                          ) + " results"
                        : "English dictionary",
            "rowIcon.image.type": "symbol",
            "rowIcon.image.src": v.icon,
          })),
        },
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
