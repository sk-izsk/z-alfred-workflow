# Validation

Run `bun run check` and `bun run package` here, then the repository README configuration checker
and the Alfred UI skill's `check_ui.py` against `workflow/`.

Tests use temporary projects and workflow data. Task creation, process inspection and signalling
are stubbed. CLI tests exercise discovery, JSON output, temporary custom-command preferences and
guards that reject execution before opening a terminal. No real scripts or servers run or stop.

Coverage: only runnable server projects/commands are listed; build/test/lint/worker/library
projects are excluded; FastAPI/Flask/Streamlit launch plans; manual server registration inside
watched-folder scope; nested/overlapping/multiple roots; newly added projects; excluded directories/symlinks;
malformed metadata isolation; package scripts; Python entries/virtualenv/Django; custom commands;
topic/phrase/type/status search, typo tolerance and private README indexing;
changed source/manager and scope guards; concurrent/expired/canceled/replayed launches; process
identity revalidation; no force kill; failure codes; live listener ownership; Dev return tokens;
search/selection restoration; sheet Back/Escape; custom edit/remove revision guards; field
environment declarations and native row IDs.

Manual checks in Alfred:

1. Use disposable example projects. Open from Dev, filter projects/scripts and use Back to confirm
   the previous search and selection are restored.
2. Run a harmless command. Verify pending, running and completed/failed states. Run a second
   command/project; confirm a duplicate is rejected.
3. With no real work running, use a disposable web server. Verify Browser appears after its
   listener exists, Stop affects only that task, and Restart waits for exit.
4. Add/edit/remove a custom command and URL; Back/Escape cancel sheets. Add another project and
   Refresh. Change/add/remove watched parent folders in Configuration.
5. Verify compact Hyper+B, custom modifiers, clamped width, focus, Actions and sheets in embedded
   and separate windows.

Terminal automation permissions and runtime behaviour depend on installed project tooling and
the selected terminal; those user-specific setups require an on-screen check.

Verified in this session: native project list rendered inside Alfred with fictional data; the
Alfred UI checker and plist lint pass. A disposable printf command completed with exit code 0
through the process supervisor. No real project server was started or stopped.
