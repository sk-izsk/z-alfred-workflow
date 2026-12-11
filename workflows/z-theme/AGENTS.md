# Theme Browser

- Independent Bun + TypeScript project. Preserve `com.izsk.theme`. Generate UI/plist from TypeScript.
- `theme` uses native Alfred UI selection events for temporary preview. `themequick` is a Script Filter that applies only on Return.
- Changes go through Alfred's `set theme` AppleScript API, with arguments passed separately. Read appearance preferences, never write them directly.
- Serialize changes with the session lock. Save the original theme and pending operation before switching. Keep quit/Back recovery and external-change ownership checks intact.
- Guard changed/removed targets, stale callbacks, closed sessions and duplicate theme names. Test with fake theme setters and temporary fixture folders. Automated tests never change the real Alfred theme.
- Native sample colours approximate the theme. Actual theme fonts and geometry belong to Alfred's main search.
- Themes are shared on the official forum and individual sharing pages. Keep forum discovery browser-based unless an official catalog API becomes available.
