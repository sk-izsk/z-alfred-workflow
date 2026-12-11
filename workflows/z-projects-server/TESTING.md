# Validation

Run `bun run check` and `bun run package`, then the README configuration checker and Alfred UI checker.

Tests use temporary saved lists, fixture projects and task state. Process creation/signals and editor
launches are stubbed. They never run a real project command, open a real editor, access Keychain, or
modify real project data.

Coverage includes adding/deduplicating folders; only saved projects appearing; keeping projects with
no scripts; removing a list entry while preserving its files; changed-target/running-task guards;
protecting corrupt saved lists; all package/Python/shell commands appearing; server classification;
changed-script and unregistered-folder launch guards; process identity/scope revalidation; duplicate,
canceled and expired launches; listener ownership; literal editor arguments and editor settings;
local topic search; and Dev/Back/search/selection navigation with native sheets.

Manual checks:

1. Open `project` inside Alfred. Add a disposable folder, enter it, search scripts and use Back.
2. Check ⌘K offers Open in your terminal and Open in your editor. Change both apps in Settings.
3. Use a disposable script/server to check run, stop, restart and browser controls. Keep unrelated
   work out of this manual check. Terminal permissions depend on the selected app.
4. Remove the saved project and confirm its files remain. Check Back/Escape close sheets.

The UI retains the standard shared width and configurable Hyper+B. Test both embedded and separate
presentation when changing the layout. Screenshots contain fictional data only.
