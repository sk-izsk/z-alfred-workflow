import { profileCommand, profileAction } from "../../../shared/ui-profile.ts";
import { execFileSync } from "node:child_process";
import { exec } from "../../../shared/proc.ts";
import { freshSelection } from "../../../shared/dashboard.ts";
import { spellingSuggestions } from "./spelling.ts";
import { grammar } from "./grammar.ts";
import { fetchExamples } from "./examples.ts";
import { normalize, suggestions, words, type Entry } from "./api.ts";
import { lookupWord } from "./lookup.ts";
import { bool, str } from "./env.ts";
import { create, read, save, current, begin, type State } from "./state.ts";
import { launchInput, backVariables, performBack } from "./navigation.ts";
import { components, render, run, sectionText, sections } from "../ui/window.ts";

await profileCommand(() => import("./env.ts"));
type Action = Record<string, unknown>;
const pulse = (command: string, s: State, fresh = false): Action => ({
  pulse: {
    src: "../bin/dict",
    args: [command, s.id, s.ticket, fresh ? "1" : "0"],
    interval: 0,
    now: true,
  },
});
const message = (error: unknown): string => (error instanceof Error ? error.message : "Word lookup failed.");
const clipboard = async (): Promise<string> => {
  const value = execFileSync("/usr/bin/pbpaste", [], { encoding: "utf8", timeout: 3000, maxBuffer: 4096 });
  return normalize(value);
};
const start = (s: State, word: string, fresh = false, replaceQuery = false): Action => {
  let query: string;
  try {
    query = normalize(word);
  } catch (e) {
    if (!begin(s, "")) return {};
    s.notice = message(e);
    save(s);
    return render(s);
  }
  if (!begin(s, query)) return {};
  const action = render(s);
  if (replaceQuery) (action.update.ids as Record<string, unknown>).query = { text: query };
  return { ...action, ...(query ? pulse("lookup", s, fresh) : { pulse: { interval: 0 } }) };
};
const empty = (word: string): Entry => ({
  word,
  phonetic: "",
  senses: [],
  synonyms: [],
  antonyms: [],
  related: [],
  licenses: [],
  at: Date.now(),
  notice: "",
});
const item = (text: string, cmd: string): Action => ({ text, action: run(cmd) });
const main = async (): Promise<Action | void> => {
  const [command = "", id = "", value = "", fresh = ""] = process.argv.slice(2);
  if (command === "prepare-origin") {
    const profile = profileAction({ str, bool });
    return {
      ...profile,
      variables: {
        ...((profile.variables || {}) as Record<string, unknown>),
        ...backVariables("dict_out", process.env.dict_query),
      },
    };
  }
  if (command === "post") {
    if (process.env.dict_out === "back") performBack(process.env.swiss_return);
    return;
  }
  if (command === "launch") {
    const origin = launchInput(process.env.dict_query),
      s = create(origin.returnTo);
    let query = origin.query;
    if (!query.trim() && bool("use_clipboard", true)) {
      try {
        query = await clipboard();
      } catch (e) {
        s.notice = message(e);
      }
    }
    try {
      query = normalize(query);
    } catch (e) {
      s.notice = message(e);
      query = "";
    }
    if (query) begin(s, query);
    else save(s);
    return {
      variables: { dict_session: s.id },
      update: { relayout: true, ids: { root: { components: components(query) } } },
      pulse: {
        src: "../bin/dict",
        args: [query ? "lookup" : "populate", s.id, s.ticket],
        interval: 0,
        now: true,
      },
    };
  }
  const s = read(id);
  if (command === "back") return { finish: { variables: { dict_out: "back", swiss_return: s.returnTo } } };
  if (command === "populate") return render(s);
  if (command === "correct") {
    if (s.entry || s.loading || !current(s, value) || !s.spelling?.includes(fresh)) return {};
    s.section = "meaning";
    return start(s, fresh, false, true);
  }
  if (command === "query") return start(s, value);
  if (command === "clipboard") return start(s, await clipboard(), false, true);
  if (command === "clear") return start(s, "", false, true);
  if (command === "refresh") return start(s, s.query, true);
  if (command === "lookup") {
    if (!current(s, value)) return {};
    let entry: Entry;
    try {
      entry = await lookupWord(s.query, fresh === "1", bool("online_fallback", true));
    } catch (e) {
      entry = empty(s.query);
      entry.notice = message(e);
    }
    if (!current(s, value)) return {};
    if (!entry.senses.length) {
      const guesses = await spellingSuggestions(s.query);
      if (!current(s, value)) return {};
      const missing = read(id);
      missing.entry = undefined;
      missing.loading = false;
      missing.examplesLoading = false;
      missing.spelling = guesses;
      missing.notice = entry.notice || "No dictionary entry found.";
      save(missing);
      return render(missing);
    }
    const latest = read(id);
    latest.entry = entry;
    if (latest.section === "tenses" && !grammar(entry)) latest.section = "meaning";
    if (["examples", "tenses"].includes(latest.section) && bool("extra_examples", true)) {
      latest.loading = false;
      latest.examplesLoading = true;
      latest.notice = "Finding more usage examples…";
      save(latest);
      return { ...render(latest), ...pulse("examples", latest, fresh === "1") };
    }
    latest.loading =
      bool("related_words", true) &&
      (!entry.nativeText || ["synonyms", "antonyms", "related"].includes(latest.section));
    latest.notice = entry.notice || (latest.loading ? "Definitions ready · finding word suggestions…" : "");
    save(latest);
    return {
      ...render(latest),
      ...(latest.loading ? pulse("related", latest, fresh === "1") : {}),
    };
  }
  if (command === "examples") {
    if (!current(s, value) || !s.entry || !bool("extra_examples", true)) return {};
    const result = await fetchExamples(s.entry, fresh === "1");
    if (!current(s, value)) return {};
    const latest = read(id);
    if (!latest.entry) return {};
    latest.entry.moreExamples = result;
    latest.examplesLoading = false;
    latest.notice = result.notice;
    save(latest);
    return render(latest);
  }
  if (command === "related") {
    if (!current(s, value)) return {};
    const extra = await suggestions(s.query, fresh === "1");
    if (!current(s, value)) return {};
    const latest = read(id),
      entry = latest.entry;
    if (!entry) return {};
    entry.synonyms = words([...entry.synonyms, ...extra.synonyms], entry.word);
    entry.antonyms = words([...entry.antonyms, ...extra.antonyms], entry.word);
    entry.related = extra.related;
    entry.suggestionsLoaded = true;
    latest.loading = false;
    latest.notice = [entry.notice, extra.notice].filter(Boolean).join(" · ");
    save(latest);
    return render(latest);
  }
  if (command === "select") {
    if (!freshSelection(s) || performance.timeOrigin < s.requestedAt) return {};
    const section = sections.find((v) => v.id === value);
    if (!section || s.section === section.id || (section.id === "tenses" && !grammar(s.entry))) return {};
    s.section = section.id;
    const needsExamples =
      s.entry &&
      !s.entry.moreExamples &&
      !s.examplesLoading &&
      bool("extra_examples", true) &&
      ["examples", "tenses"].includes(section.id);
    if (needsExamples) {
      s.examplesLoading = true;
      s.notice = "Finding more usage examples…";
      save(s);
      return { ...render(s), ...pulse("examples", s) };
    }
    const needsSuggestions =
      s.entry?.nativeText &&
      !s.entry.suggestionsLoaded &&
      !s.loading &&
      bool("related_words", true) &&
      ["synonyms", "antonyms", "related"].includes(section.id);
    if (needsSuggestions) {
      s.loading = true;
      s.notice = "Apple has no structured thesaurus results here · checking Datamuse…";
    }
    save(s);
    return { ...render(s), ...(needsSuggestions ? pulse("related", s) : {}) };
  }
  if (command === "open" || command === "copy-word") {
    if (!s.query || !s.entry) return {};
    return { copy: { type: "text", src: command === "copy-word" ? s.query : sectionText(s) } };
  }
  if (command === "apple-source") {
    if (!s.query) return {};
    return { open: { type: "url", src: "dict:///" + encodeURIComponent(s.query) } };
  }
  if (command === "license") {
    const license = s.entry?.licenses[0];
    return license ? { open: { type: "url", src: license.url } } : {};
  }
  if (command === "source") {
    if (!s.query) return {};
    return {
      open: { type: "url", src: "https://en.wiktionary.org/wiki/" + encodeURIComponent(s.query) },
    };
  }
  if (command === "configure") {
    await exec(
      "/usr/bin/osascript",
      ["-e", 'tell application id "com.runningwithcrayons.Alfred" to reveal workflow "com.izsk.dictionary"'],
      { timeoutMs: 5000 },
    );
    return {};
  }
  if (command === "menu") {
    return {
      popupmenu: {
        src: "actionsButton",
        menu: [
          s.entry ? item("Copy Section", "open") : { text: "Copy Section" },
          s.entry ? item("Copy Word", "copy-word") : { text: "Copy Word" },
          item("Look Up Clipboard", "clipboard"),
          item("Clear", "clear"),
          item("Refresh", "refresh"),
          item("Open Full Entry in Dictionary", "apple-source"),
          item("Open in Wiktionary", "source"),
          ...(s.entry?.licenses[0]
            ? [item("Definition License — " + s.entry.licenses[0].name, "license")]
            : []),
          item("Configuration…", "configure"),
        ],
      },
    };
  }
  throw new Error("Unknown Dictionary action.");
};
try {
  const result = await main();
  if (result) process.stdout.write(JSON.stringify(result));
} catch (error) {
  process.stdout.write(
    JSON.stringify({
      update: { ids: { statusLabel: { text: message(error), colour: "systemRedColor" } } },
    }),
  );
}
