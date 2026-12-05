# Verification

Run `bun run check`, `bun run package`, the Alfred UI checker and generated README configuration check.

Seven tests cover the offline catalog, favorite/recent persistence, variant Back history, layout switching, the reference grid structure, six skin-tone choices, family selection, category filtering and the selection footer. Tests use temporary data and do not copy/paste or automate keystrokes.

The real installed Alfred window was captured and visually compared with the supplied reference on 2026-12-05: twelve columns in the same glyph order, no grid captions, purple rounded selection outline, category tabs, six swatches with a circular selected outline, search icon, party menu and selected glyph/name footer. The shared width is 780; appearance follows the user's Alfred/macOS theme. Back remains visible as required by repository conventions, and List/Favorites/Recent remain in the party menu and Actions. The README grid image is this actual native window, showing only the bundled public Unicode catalog.

Physical clicks, skin-tone control interaction and small-screen rendering still need user confirmation; handler tests are not a substitute for those checks. No System Events keystrokes were sent.
