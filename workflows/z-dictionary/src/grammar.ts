import nlp from "compromise";
import type { Entry } from "./api.ts";
export type Form = { label: string; text: string };
export type Grammar = { base: string; forms: Form[] };
// Only an entry explicitly identifying a verb may enable this view. Never conjugate a noun by guessing.
export const grammar = (entry?: Entry): Grammar | undefined => {
  if (!entry) return;
  const header = entry.nativeText?.split(/\b(?:PHRASES|ORIGIN|USAGE)\b/)[0] || "";
  const nativePart = /\b(adjective|adverb|noun|verb|pronoun|preposition|conjunction|exclamation)\b/i.exec(
    header,
  );
  const nativeVerb =
    nativePart?.[1]?.toLowerCase() === "verb"
      ? nativePart
      : /\bverb\s*(?=\((?:[a-z]+s|,?\s*[a-z]+ing|past)\b)/i.exec(header);
  const reference =
    /\b(?:past(?: tense| participle)?|present participle|third person singular(?: present)?) of ([a-z]+)\b/i.exec(
      header.slice(0, 300),
    );
  if (entry.nativeText ? !nativeVerb && !reference : !entry.senses.some((s) => s.part === "verb")) return;
  if (!/^[a-z]+$/i.test(entry.word)) return;
  const doc = nlp(reference?.[1]?.toLowerCase() || entry.word.toLowerCase());
  doc.tag("Verb");
  const conjugated = doc.verbs().conjugate()[0] as Record<string, string> | undefined;
  if (!conjugated?.Infinitive || !conjugated.PastTense || !conjugated.Gerund) return;
  const base = conjugated.Infinitive;
  const local = nativeVerb
    ? header
        .slice(nativeVerb.index + nativeVerb[0].length)
        .slice(0, 500)
        .split(/\s\d+\s/)[0] || ""
    : "";
  const form = (pattern: RegExp): string => pattern.exec(local)?.[1]?.toLowerCase() || "";
  const past = form(/\(past(?: tense)?;?\s+([a-z]+)/i) || conjugated.PastTense;
  const participle =
    form(/\(past participle;?\s+([a-z]+)/i) || conjugated.Participle || (past.endsWith("ed") ? past : "");
  const present = form(/^\s*\(([a-z]+)\)/i) || conjugated.PresentTense || "";
  const gerund = form(/\(,?\s*([a-z]+ing)\b/i) || conjugated.Gerund;
  const forms = [
    { label: "Base form", text: base },
    { label: "Present · he / she / it", text: present },
    { label: "Past", text: past },
    { label: "Future", text: "will " + base },
    { label: "Present participle", text: gerund },
    ...(participle ? [{ label: "Past participle", text: participle }] : []),
  ].filter((v) => !!v.text);
  return { base, forms };
};
