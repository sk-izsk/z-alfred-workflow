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

## Sheet and Ghostty regression checks

Remove-command review sheets and command forms use vertical inline layout; stacked views
overlay their children. Run actions stay asynchronous. Tests cover these contracts and Ghostty's
native surface-configuration construction, including safe error-code reporting.

Previously verified in Alfred with fictional data: review and command forms, including visible error
messages, render on separate lines. An isolated Alfred → Ghostty → Project runner check executed
a disposable Bun package script, wrote a temporary marker and completed with exit code 0. No real
project script or server was started or stopped.

## Detached input regression

Detached task groups receive input through a pipe; they never inherit the parent session's
terminal device. This avoids the macOS Node startup assertion in terminal initialisation.
Stream tests check forwarding, broken-pipe cleanup, and keeping parent stdin open.

Manual verification used a disposable pseudo-terminal and the normal task runner/package-script
path. Node v25.6.1 executed a script and wrote its marker with exit code 0. The installed Next.js
v16.4.6 CLI also completed its read-only version command with exit code 0. No application server
was started and no Node installation or application files were changed.

## Shell environment regression

The terminal loads the interactive login environment once. The task shell inherits it with
startup files disabled, so it cannot reset PATH. A fixture uses private startup files and a fake
Bun executable: the old non-interactive or repeated-login paths reproduce exit 127; the production
terminal/task shell flags execute the fixture successfully.

Manual validation used Alfred → Ghostty → bun run dev → bare node and Next.js commands, with no
PATH exports or absolute runtime paths added to the test. Node v25.6.1 and Next.js v16.4.6 both
resolved and completed with exit code 0. Only version commands ran; no application server started.


## Direct execution and browser regression

Return on a script and Run/Restart actions execute without a confirmation sheet. The project menu
binds quick server actions to that project's detected command and revision. Run & Open reuses a
pending/running task, waits up to 60 seconds for its listener and uses the default browser.

Tests stub terminal launches and URL opens. They cover direct execution, startup waits, preferred
server selection, source/scope changes, duplicate task reuse, replaced processes, unrelated ports,
non-web commands, disappeared listeners, remote URLs and timeouts. Package-script server flags are
respected even when `bun run dev` hides the framework name. Back/search/selection restoration and
custom-command sheets retain their existing checks.


## Browser preferences

Browser tests stub application inspection and launching. They cover global/project precedence,
explicit system-default overrides, clearing an override, independent persisted project choices,
stale/wrong targets, missing/non-browser apps, literal application paths and unlisted browsers.
Every server-opening action shares the same browser opener, including the background Run & Open
worker. Installed-browser discovery uses Launch Services and filters for declared HTTP(S) and HTML-document handlers;
the native application picker remains available if discovery is unavailable.
