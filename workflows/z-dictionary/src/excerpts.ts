// Apple supplies plain text, not separate senses: display short verbatim excerpts, never generated prose.
export const shortText = (value: string, limit = 260): string => {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit);
  return text.slice(0, end > limit / 2 ? end : limit).trimEnd() + "…";
};
const speech =
  /\b(adjective|adverb|noun|verb|exclamation|interjection|preposition|pronoun|conjunction|determiner)\b/i;
export const nativeExcerpts = (
  raw: string,
  limit = 3,
): { meanings: string[]; examples: string[]; senses: { meaning: string; example: string }[] } => {
  let text = raw.replace(/\s+/g, " ").split(/\b(?:ORIGIN|PHRASES|DERIVATIVES|USAGE NOTE)\b/)[0] || "";
  const header = speech.exec(text);
  if (header && header.index < 240) text = text.slice(header.index + header[0].length);
  text = text.replace(/^(?:\s*\([^)]*\))+/u, "").trim();
  const senses: { meaning: string; example: string }[] = [];
  const meanings: string[] = [],
    examples: string[] = [];
  for (const piece of text.split(/\s*•\s*|\s+\d{1,2}\s+(?=[\p{L}[(])/u)) {
    const clean = piece
      .trim()
      .replace(/^\d+\s+/, "")
      .replace(/^\[[^\]]{1,80}\]\s*/, "");
    if (!clean) continue;
    const colon = clean.indexOf(":");
    const meaning = shortText(colon >= 0 ? clean.slice(0, colon) : clean);
    const include = meaning && !meanings.includes(meaning) && meanings.length < limit;
    let firstExample = "";
    if (colon >= 0) {
      for (const value of clean.slice(colon + 1).split(/\s+\|\s+/)) {
        const example = shortText(value.split(/\.\s+(?:noun|verb|adjective|adverb)\b/)[0] || "");
        firstExample ||= example;
        if (example && !examples.includes(example) && examples.length < limit) examples.push(example);
      }
    }
    if (include) {
      meanings.push(meaning);
      senses.push({ meaning, example: firstExample });
    }
    if (meanings.length >= limit && examples.length >= limit) break;
  }
  return { meanings: meanings.slice(0, limit), examples: examples.slice(0, limit), senses };
};
