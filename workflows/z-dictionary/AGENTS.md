# Dictionary

- Independent Bun + TypeScript project; preserve com.izsk.dictionary and generate UI/plist.
- Use shared helpers and JXA Dictionary Services first. A native hit makes no automatic network request.
- English definitions fall back to Free Dictionary API when native lookup misses. Missing thesaurus sections may request Datamuse when opened. Additional examples may request Tatoeba only on opening Examples/Tenses, with the dedicated setting enabled.
- Clipboard is read only on empty invocation or explicit action. Validate input before any request.
- Keep definitions, synonyms, antonyms and related suggestions distinct; never invent examples or synonyms.
- Ignore stale async results, cap response sizes and cache only validated provider data.
- Native markdown/details with visible configurable Back; root Back restores Swiss. No web view.
- Tests mock fetch and use temporary data; never real clipboard, Keychain or network in tests.
- Follow RELEASING.md, preserve notices and run check/package/UI/README configuration checks.

- Tenses & forms is conditional on a dictionary-identified supported verb; never show a zero-result tense tab for nouns/adjectives. Keep dictionary-provided forms ahead of rules.
- Examples exclude the sentences already displayed with meanings, retain corpus attribution/licenses and never fabricate practice sentences.
