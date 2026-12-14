# Releasing a workflow

Versions belong to individual workflows. Use these tag names in this repository:

| Project folder | Tag | Release asset |
| --- | --- | --- |
| `workflows/z-bitwarden` | `z-bitwarden/vX.Y.Z` | `Bitwarden.alfredworkflow` |
| `workflows/z-vscode` | `z-vscode/vX.Y.Z` | `VS Code.alfredworkflow` |
| `workflows/z-cald` | `z-cald/vX.Y.Z` | `Calendar.alfredworkflow` |
| `workflows/z-brew` | `z-brew/vX.Y.Z` | `Brew.alfredworkflow` |
| `workflows/z-speedtest` | `z-speedtest/vX.Y.Z` | `Speed Test.alfredworkflow` |
| `workflows/z-dictionary` | `z-dictionary/vX.Y.Z` | `Dictionary.alfredworkflow` |
| `workflows/z-github` | `z-github/vX.Y.Z` | `GitHub.alfredworkflow` |
| `workflows/z-kill-process` | `z-kill-process/vX.Y.Z` | `Kill Process.alfredworkflow` |
| `workflows/z-adhan-time` | `z-adhan-time/vX.Y.Z` | `Adhan Time.alfredworkflow` |
| `workflows/z-currency` | `z-currency/vX.Y.Z` | `Currency Exchange.alfredworkflow` |
| `workflows/z-splitwise` | `z-splitwise/vX.Y.Z` | `Splitwise.alfredworkflow` |
| `workflows/z-calculate-anything` | `z-calculate-anything/vX.Y.Z` | `Calculate Anything.alfredworkflow` |
| `workflows/z-workflow-manager` | `z-workflow-manager/vX.Y.Z` | `Workflow Manager.alfredworkflow` |
| `workflows/z-keywords` | `z-keywords/vX.Y.Z` | `Workflow Keywords.alfredworkflow` |
| `workflows/z-theme` | `z-theme/vX.Y.Z` | `Theme Browser.alfredworkflow` |
| `workflows/z-notion` | `z-notion/vX.Y.Z` | `Notion.alfredworkflow` |
| `workflows/z-flix` | `z-flix/vX.Y.Z` | `Flix.alfredworkflow` |
| `workflows/z-translate` | `z-translate/vX.Y.Z` | `Translate.alfredworkflow` |
| `workflows/z-folder-navigator` | `z-folder-navigator/vX.Y.Z` | `Folder Navigator.alfredworkflow` |
| `workflows/z-tag-manager` | `z-tag-manager/vX.Y.Z` | `Tag Manager.alfredworkflow` |
| `workflows/z-system-monitor` | `z-system-monitor/vX.Y.Z` | `System Monitor.alfredworkflow` |
| `workflows/z-mole` | `z-mole/vX.Y.Z` | `Mole.alfredworkflow` |
| `workflows/z-dev` | `z-dev/vX.Y.Z` | `Dev.alfredworkflow` |
| `workflows/z-dev-servers` | `z-dev-servers/vX.Y.Z` | `Dev Servers.alfredworkflow` |
| `workflows/z-projects-server` | `z-projects-server/vX.Y.Z` | `Project.alfredworkflow` |
| `workflows/z-bluetooth` | `z-bluetooth/vX.Y.Z` | `Bluetooth.alfredworkflow` |
| `workflows/z-wifi` | `z-wifi/vX.Y.Z` | `Wi-Fi.alfredworkflow` |
| `workflows/z-dev-cache-cleaner` | `z-dev-cache-cleaner/vX.Y.Z` | `Dev Cache Cleaner.alfredworkflow` |
| `workflows/z-dev-utils` | `z-dev-utils/vX.Y.Z` | `Dev Utils.alfredworkflow` |
| `workflows/z-leetcode` | `z-leetcode/vX.Y.Z` | `LeetCode.alfredworkflow` |
| `workflows/z-launchpad` | `z-launchpad/vX.Y.Z` | `Launchpad.alfredworkflow` |
| `workflows/z-gif-search` | `z-gif-search/vX.Y.Z` | `GIF Search.alfredworkflow` |
| `workflows/z-emoji` | `z-emoji/vX.Y.Z` | `Emoji Picker.alfredworkflow` |
| `workflows/z-lunar` | `z-lunar/vX.Y.Z` | `Lunar Controls.alfredworkflow` |
| `workflows/z-shortcuts` | `z-shortcuts/vX.Y.Z` | `Shortcuts.alfredworkflow` |
| `workflows/z-sound` | `z-sound/vX.Y.Z` | `Sound.alfredworkflow` |
| `workflows/z-displays` | `z-displays/vX.Y.Z` | `Displays.alfredworkflow` |
| `workflows/z-drives` | `z-drives/vX.Y.Z` | `Drives.alfredworkflow` |
| `workflows/z-background` | `z-background/vX.Y.Z` | `Background Items.alfredworkflow` |
| `workflows/z-menubar` | `z-menubar/vX.Y.Z` | `Menu Bar.alfredworkflow` |
| `workflows/z-camera` | `z-camera/vX.Y.Z` | `Camera.alfredworkflow` |
| `workflows/z-window-navigator` | `z-window-navigator/vX.Y.Z` | `Window Navigator.alfredworkflow` |
| `workflows/z-world-clock` | `z-world-clock/vX.Y.Z` | `World Clock.alfredworkflow` |
| `workflows/z-swiss` | `z-swiss/vX.Y.Z` | `Swiss.alfredworkflow` |
| `workflows/z-weather` | `z-weather/vX.Y.Z` | `Weather.alfredworkflow` |
| `workflows/z-map` | `z-map/vX.Y.Z` | `Maps.alfredworkflow` |

1. Bump `version` in the selected workflow's `package.json`.
2. In that folder, run `bun install --frozen-lockfile`, `bun run check` and `bun run package`.
3. Inspect `dist/*.alfredworkflow` with `unzip -l`; verify it contains the runtime bundle, license
   and notices, with no `prefs.plist`, secrets or development files. Try it in Alfred.
4. Commit the version and rebuilt tracked files, open a PR into `dev`, and merge after checks pass.
5. From the repository root, tag the merged commit and push only that tag. For example:

```bash
git switch dev
git pull --ff-only origin dev
git tag z-bitwarden/v1.0.1
git push origin z-bitwarden/v1.0.1
```

The release action checks that the tag version matches `package.json`, checks and packages only
that workflow, then creates its GitHub release with the asset and generated notes. Workflows can
have different versions. Do not push the original `v*` tags to this repository.
Do not reuse an already published version just to migrate it; historical downloads remain at
the links in the root README. Publishing requires GitHub Actions to have write access to contents.
