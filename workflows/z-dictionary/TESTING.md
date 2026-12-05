# Verification

Run check/package in this workflow, the Alfred UI checker on workflow/, and the root README configuration checker. Automated tests mock native lookup/fetch and use temporary cache directories. They cover native priority, online/offline fallback, invalid inputs/responses, response size bounds, lexical separation, caching and stale fallback, delayed-request tickets, Swiss Back, safe markdown and native details.

Manual read-only probe on 2026-12-05: Dictionary Services returned local entries for two harmless sample words and no result for an invented word. Calls took approximately 2–36 ms inside the native process. A sandboxed probe returned no result; normal unsandboxed macOS lookup succeeded. No user clipboard contents or Keychain were read for these checks.

The illustrative screenshot is rendered with synthetic data in a throwaway Alfred UI window. No keystrokes are sent to the user's apps. Physical rendering, typing/scrolling and clipboard behavior should be checked in Alfred; automated tests cannot establish pixel-perfect layout.

Examples/forms tests cover hidden noun/adjective tabs, native irregular overrides, regular conjugation, duplicate exclusions, bounded and attributed corpus responses, form-specific requests, cache reuse/partial failure, stale results and live navigation. Tests use stubs only. A read-only public Tatoeba probe confirmed the current production schema, two additional sentences for a noun with no tense tab, and 13 corpus sentences for a verb with a visible tense tab (one form request failed; other sentences stayed available); corpus coverage and grammatical sense vary. No new GUI preview or keystroke automation was used.

Spelling tests stub the native checker and cover candidate validation/capping, optional checker failure, compact header actions, reset on new queries, and rejected stale/unlisted correction choices. A separate read-only AppKit probe returned multiple guesses for a harmless misspelling.
