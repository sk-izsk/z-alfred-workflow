# Verification

Run check/package in this workflow, the Alfred UI checker on workflow/, and the root README configuration checker. Automated tests mock native lookup/fetch and use temporary cache directories. They cover native priority, online/offline fallback, invalid inputs/responses, response size bounds, lexical separation, caching and stale fallback, delayed-request tickets, Swiss Back, safe markdown and native details.

Manual read-only probe on 2026-12-05: Dictionary Services returned local entries for two harmless sample words and no result for an invented word. Calls took approximately 2–36 ms inside the native process. A sandboxed probe returned no result; normal unsandboxed macOS lookup succeeded. No user clipboard contents or Keychain were read for these checks.

The illustrative screenshot is rendered with synthetic data in a throwaway Alfred UI window. No keystrokes are sent to the user's apps. Physical rendering, typing/scrolling and clipboard behavior should be checked in Alfred; automated tests cannot establish pixel-perfect layout.
