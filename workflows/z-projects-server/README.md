# Project for Alfred 6

Your saved projects, their servers and scripts, and shortcuts to your terminal and code editor.

![Project with fictional example projects](assets/screenshots/projects.png)

## Requirements

macOS, Alfred 6 with Powerpack, and Node.js 22+ or Bun. Install your preferred terminal, code editor,
project runtimes and dependencies separately. Nothing is installed automatically.

## Open and add a project

Type `project`, or choose **Project** in `dev` (Dev 0.5.0+).
Choose **Add Project** or **⌘K → Add Project…**, then select a folder. Only folders you add appear
in the list. Add another folder the same way. There are no parent folders to configure or watch.

Select a saved project and press **Return** to see its available commands:

- `package.json` scripts, including dev/server, build, test and worker commands. The lockfile selects
  pnpm, Yarn, Bun or npm.
- Python files at the project root and in `scripts/` or `bin/`, plus simple console entries from
  `pyproject.toml`. Python uses an existing `.venv/bin/python` first, otherwise **Python executable**.
- Common Python server entry points, such as Django, Flask, FastAPI and Streamlit.
- Shell `.sh` files at the project root and in `scripts/` or `bin/`.

Server commands are labelled **Server**. Projects with no detected scripts still appear and can be
opened in your terminal/editor. **Add Command…** lets you save a custom command and optional localhost
URL for the selected project. Metadata reloads when you open a project or use **⌘R**.

## Actions and settings

- **Return** on a command runs it immediately in your chosen terminal, without a confirmation sheet.
- On a selected project, **⌘K → Run Server & Open in Browser** starts its detected server and
  opens the local website when its listening port is available. **Run Server** starts it without
  opening a browser. The workflow prefers an already running server, otherwise `dev`, `server`,
  `serve`, `start`, then `preview`. Open the script list to choose a different command.
- **⌘K → Open in Browser** opens the selected project's live web server without restarting it.
  If several URLs are available, choose one from the menu. The same browser actions appear on server
  scripts. Run & Open reuses an already running task; it does not launch a duplicate server.
- **⌘K → Open in Terminal / Open in Editor** opens the project folder in the selected apps.
- **⌘K → Workflow Settings…** lets you choose the **Terminal application** and **Code editor**.
  VS Code is the default editor. The menu also offers Open in RSCode, and RSCode can be selected as the default.
- Running commands offer **Stop / Restart**, without an extra run/restart confirmation. A running web server offers **Open in Browser** once
  its listener is available. Multiple projects and scripts can run together.
- **Remove Project from List** removes the saved entry and leaves its files in place. Stop its
  running commands first.
- **Back** closes a sheet, returns from scripts to the project list with search/selection restored,
  then returns to Dev when opened there, or Alfred search otherwise.

Search your saved projects by name or topic, such as `youtube` or `Python projects about YouTube`.
Search uses local names, descriptions, keywords and README topics. Small typos are tolerated.

## Browser preferences

In **Workflow Settings → Browser application**, choose any installed browser `.app`. Leave it empty
to use the macOS default. This applies to both **Open in Browser** and **Run Server & Open in Browser**.

For a saved project, choose **⌘K → Browser for This Project…**. Pick an installed browser, use
**Choose Another Browser…** to select a different `.app`, or select **System Default**. **Use Workflow
Setting** clears the override so that project follows the main setting again. Project overrides apply
only to that project and are saved locally. Action labels show the effective browser name.

## Safety and privacy

Adding a project reads only its metadata. Pressing Return on a script or choosing Run/Restart executes
project code immediately; there is no confirmation sheet.
Commands are checked again before launch; changed commands or unregistered folders are rejected.
Only tasks started by this workflow can be stopped. Stop verifies PID, start time, command, working
folder and private process group before sending SIGTERM. No force kill is used. Commands that
daemonise or detach are outside these controls. Closing the workflow leaves tasks running.

The saved list, custom commands and task state stay on this Mac. Output stays in the terminal and
is not saved by the workflow. README topics are hashed. Detected URLs retain only their localhost
origin. Custom URLs may include paths, but not credentials, query strings or fragments. Keep secrets
in your existing environment/secret manager rather than commands or URLs. Projects and apps must
already be installed and configured. Browser actions use your chosen browser and only validated
localhost URLs belonging to a live task. Run & Open waits up to 60 seconds for a listening port;
startup failures/timeouts appear in the terminal (and in the script's status tooltip/footer).
No browser tab opens for an exited or replaced process.

## Configuration

<!-- config:start (generated by scripts/readme-config.ts from info.plist; do not edit) -->
Open the workflow in Alfred Preferences → **Configure Workflow**.

| Setting | Default | What it does |
| --- | --- | --- |
| Keyword | `project` | Open your saved projects. |
| Python executable | `python3` | Use the project's .venv/bin/python first, otherwise this executable. No environments or dependencies are installed. |
| Back shortcut | Hyper+B (`⌃⌥⇧⌘B`) | Hyper modifier checkboxes plus a Back key; turn Hyper off to use a custom shortcut instead. |
| Terminal application | Ghostty | Used for terminal commands and Open Terminal Here. Install the selected terminal separately. |
| Custom terminal executable | — | Only used when Custom executable is selected. |
| Custom terminal arguments (JSON) | `["-e","/bin/zsh","-lc","{command}"]` | JSON argument array. {command} is the command plus an interactive shell; {cwd} is the working folder. No shell interpolation is applied to the argument array. |
| Code editor | VS Code | Used by Open in Editor. Install the selected app separately. |
| Custom code editor | — | App name or absolute .app path, used when Custom app is selected. |
| Browser application | — | Choose any installed browser .app for server URLs. Leave empty for the macOS default. Override individual projects with Actions → Browser for This Project. |
| Refresh interval (seconds) | `5` | Refresh task status only while this window is open; range 2–60 seconds. Project scripts reload on open and Refresh. |
| Actions shortcut | `⌘K` | Open actions. |
| Node.js executable | — | Optional absolute executable path. |
| Open window | Inside Alfred |  |
<!-- config:end -->

## Development

```sh
bun install --frozen-lockfile
bun run check
bun run package
bun run link
```

Package: `dist/Project.alfredworkflow`. Tests use temporary fixtures and stub process signals and
app launches. See [TESTING.md](TESTING.md). The existing workflow identifier is retained for upgrades.

## Credits and AI disclosure

Original implementation using this repository's shared native UI, sheet, navigation, configuration,
process and terminal helpers. Icon: original repository utility artwork; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Built with help from AI tools.
