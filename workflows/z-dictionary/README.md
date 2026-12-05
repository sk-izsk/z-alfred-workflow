# Dictionary

Look up words from Alfred using Apple’s local dictionaries first, with online fallbacks for missing entries and thesaurus data.

![Dictionary with illustrative sample data](assets/dictionary.png)

## Requirements

macOS, Alfred 6 with Powerpack, and Node.js or Bun. Enable/download your preferred dictionaries in Apple’s Dictionary app for local results. Free Dictionary API’s fallback is English. Internet access is needed only for online fallbacks and optional additional examples; no API key is needed by their currently documented endpoints.

## Usage

Open via the **`dict`** keyword: `dict bright`. Invoke `dict` without text to use a word from the clipboard, or open Dictionary in **Swiss**. Clipboard reading on empty invocation can be disabled in Workflow Configuration. Edit the search field and press Return or pause typing to look up another word. Long text, URLs and inputs exceeding 100 characters are rejected before lookup. If no entry is found, up to five local spelling guesses appear as compact buttons in a left-aligned row directly below the search field. Click one to replace the query and look it up; nothing is autocorrected. Valid words keep their normal results. Spelling guesses use macOS locally and make no network request.

- **Meaning & usage** shows up to three short, verbatim meaning excerpts from Apple Dictionary, each with a matching example when supplied. If Apple has no entry, Free Dictionary API supplies English definitions and any provided usage examples.
- **Synonyms**, **Antonyms** and **Similar words** show distinct relationships. Apple’s public lookup API returns plain text rather than structured thesaurus fields. Opening a missing thesaurus section requests Datamuse when Word suggestions is enabled. A native meaning lookup alone makes no network request.
- **Examples** adds up to ten different sentences, excluding the examples already shown in Meaning & usage. It first extracts more native examples, then requests additional English sentences from Tatoeba when this tab is opened. For verbs, separate searches include past, participle and future forms so one form does not crowd out the others. Each online sentence retains its contributor, source link and license. Missing examples are labeled rather than invented.
- **Tenses & forms** appears only for supported single-word English verbs identified by the dictionary. Nouns, adjectives and unsupported entries have no empty tense tab. Forms include present, past, future and participles where available, with additional usage sentences alongside the matching form. Native irregular forms take priority over the bundled English grammar rules. Rules are guidance; meaning and dialect can affect conjugation.
- Select text in the native details pane and copy it with Command-C for a replacement word. **Copy Section** / Command-Shift-C copies the concise visible section as Markdown. Similar words are broader meaning-related suggestions and may not fit the same sentence.

Definitions appear before slower suggestions. Older responses cannot overwrite a newer search. An unavailable provider leaves native results visible and reports the missing data. Refresh bypasses online caches and retries the native lookup first.

## Actions

Command-K offers Copy Section, Copy Word, Look Up Clipboard, Clear, Refresh, Open Full Entry in Dictionary, Open in Wiktionary, Definition License (when provided) and Configuration. Back defaults to **Hyper+B** and is visible in the footer, outside Actions. It restores the Swiss search and selected tool when launched there; direct launch returns to Alfred search. The standard screen-aware width is 780 points, and overflow scrolls in native views.

## Privacy and sources

Apple Dictionary uses the active dictionaries on this Mac through Dictionary Services; no Apple dictionary content is bundled. A native hit is displayed locally. Online definition fallback sends the word to **api.dictionaryapi.dev**; opening an unavailable thesaurus section sends it to **api.datamuse.com** when suggestions are enabled. Clipboard text is read only on empty invocation or the explicit clipboard action, never in the background. Opening Examples or Tenses & forms also sends the word and up to four inflections to **api.tatoeba.org** when Additional usage examples is enabled. Grammar rules run locally using the bundled MIT-licensed compromise library. No keys, tokens or accounts are required or stored.

Disable **Online definition fallback, Word suggestions and Additional usage examples** for local-only use. Online responses are reused for up to seven days; cached fallbacks are marked if refresh fails. Lookup cache and window state live in Alfred’s cache directory, not Workflow Configuration or synced workflow files. Successful corpus requests are cached for seven days; failed requests retain available sentences and can be retried with Refresh. There is no automatic timer or history service. Provider attribution stays in the footer; source and license links are available in Actions.

Datamuse has announced that API keys will be required starting **February 1, 2027**. The key transport is not yet documented on the API page. This version uses today’s documented endpoint; a future integration update may be needed. Failure of that service does not prevent local definitions or the separate definition fallback.

## Configuration

<!-- config:start (generated by scripts/readme-config.ts from info.plist; do not edit) -->
Open the workflow in Alfred Preferences → **Configure Workflow**.

| Setting | Default | What it does |
| --- | --- | --- |
| Keyword | `dict` | Open Dictionary. |
| Back shortcut | Hyper+B (`⌃⌥⇧⌘B`) | Hyper modifier checkboxes plus a Back key; turn Hyper off to use a custom shortcut instead. |
| Use clipboard on empty invocation | On |  |
| Online definition fallback | On |  |
| Word suggestions | On |  |
| Additional usage examples | On |  |
| Actions shortcut | `⌘K` | Open actions. |
| Node.js executable | — | Optional absolute executable path. |
| Open window | Inside Alfred |  |
<!-- config:end -->

## Development

Run in this folder:

```sh
bun install --frozen-lockfile
bun run check
bun run package
```

Install `dist/Dictionary.alfredworkflow` as a normal copy in Alfred’s configured preferences sync folder for use across computers. Each Mac needs its own runtime, active dictionaries and internet access for online results. Do not use development symlinks for syncing. UI and metadata are generated from TypeScript. Tests use fixtures, stubbed native lookup/fetch and temporary cache directories; they never read the real clipboard or dictionaries.

## Credits

[Apple Dictionary Services](https://developer.apple.com/documentation/coreservices/1446842-dcscopytextdefinition), [Free Dictionary API](https://dictionaryapi.dev/) / [source](https://github.com/meetDeveloper/freeDictionaryAPI), and [Datamuse](https://www.datamuse.com/api/), [Tatoeba](https://tatoeba.org/) / [API](https://api.tatoeba.org/), and [compromise](https://github.com/spencermountain/compromise) (MIT). Individual online definitions retain their returned license and Wiktionary attribution. This is an independent workflow; no Raycast extension, Apple dictionary data, binary is bundled; compromise and its MIT dependencies are bundled as JavaScript. Original icon: izsk, using Apple SF Symbols.

## AI disclosure

Built with help from AI tools, directed and tested by a human. Review the code before use and report issues on this repository.
