# Projects Server for Alfred 6

Find projects with a runnable server, then start, stop or open them inside Alfred.

![Projects Server showing example projects](assets/screenshots/projects.png)

## Requirements

macOS, Alfred 6 with Powerpack, and Node.js 22+ or Bun. Install the runtimes, package managers,
project dependencies and selected terminal separately. Nothing is installed automatically.

## Open and choose folders

Type `projects-server`, or choose **Projects Server** inside `dev` (Dev 0.4.0+).
Install the independent Projects Server workflow and the updated Dev launcher to use both.

In **Actions → Watched Folders / Configuration…**, set **Watched parent folders** to one absolute
path per line. `~` is supported. For example:

```text
~/Projects
/Volumes/Development/Client Projects
```

Projects are discovered recursively on open, on **⌘R**, and at most once a minute while the window
is open. New projects need no registration. Changing parent folders takes effect on the next
scan. Depth defaults to six levels. Symlinked directories, hidden folders, dependencies, virtual
environments and build output are skipped. Scans stop at 10,000 folders and show a warning;
narrow the watched folders if needed.

## Search

Type a topic such as `youtube`, or a phrase such as `show my Python projects based on YouTube`.
Search checks project names/paths, descriptions, keywords, script names/types and the first 32 KB
of a local README. Name matches rank first; common words in a phrase are ignored, `yt` matches
YouTube, and names/descriptions tolerate small typos. Queries can include `running`, `Python`,
`JavaScript`, `TypeScript` or `web`. Search stays local and never runs a command. It matches local
project metadata rather than asking an online AI service to infer a project's purpose.
README topics are stored as word hashes; full README text is not copied into the discovery cache.

## Server projects

The list shows only projects with an identifiable server command. Select a project to see its
servers. Build, test, lint, migration and worker commands are hidden, along with projects that
have no server. Merely depending on a web framework does not put a project in the list.

Detection covers common web commands such as Vite, Next, Astro, Flask, Django, uvicorn and
Streamlit, plus JavaScript entry points that start a listener and Python Flask/FastAPI apps.
Python uses an existing `.venv/bin/python` first, otherwise **Python executable**.
Detection reads files without executing them; unusual launchers may need one manual entry.

If a server is missing, choose **Actions → Add Server…**, select its project folder, and enter
its name and start command (plus an optional localhost URL). This also works from the main list
when the project was not detected. The folder must be inside a watched parent. Nothing runs
until you review and start the server. Saved entries can be edited or removed after stopping.

Optionally keep a portable server definition in `.projects-server.json` at the project root:

```json
{
  "name": "Example API",
  "scripts": {
    "API": { "command": ".venv/bin/python -m uvicorn app:app --reload", "url": "http://localhost:8000/docs" },
    "Custom server": { "command": "./start-local", "server": true }
  }
}
```

Use `server: true` for an unrecognised server launcher, or `server: false` to hide an entry.

## Actions

- **Return** on a stopped server opens its command review; **Start Server** launches it in your
  configured terminal. Output stays visible there. Different project servers can run together.
- **⌘K** offers Start, Stop, Restart, Open in Browser, Add Server, Open Terminal, Finder,
  Refresh and Workflow Configuration, as applicable.
- Web tasks offer **Open in Browser** after their listener exists. Local URLs printed by the task
  are detected; common web commands can also use their listening ports. Set a custom URL for
  HTTPS, a specific route or an unrecognised server. Multiple live URLs appear in a menu.
  Browser actions recheck that the listener belongs to this task. Discovery sends no HTTP requests.
- **Stop Server** sends SIGTERM to the verified process group. **Restart Server…** reviews the
  command, waits for that group to exit, then starts a new task. Pending launches can be canceled.
- **Back** (Hyper+B by default) closes sheets, returns from servers to the project list with its
  search/selection restored, then returns to Dev when opened there, or Alfred search otherwise.

## Safety and privacy

Discovery only reads metadata; nothing runs automatically. Review commands only in projects you
trust: package scripts and Python imports execute project code. Commands are checked again before
launch. Duplicate launches of the same script are blocked.

Only tasks launched by Projects Server can be stopped. Stop checks PID, private process group,
start time, command, working folder and watched-folder scope before signalling. It never selects
an arbitrary process by port or force kills. Removing a watched folder leaves its tasks running;
add it back before controlling those tasks. Scripts must stay in the foreground; processes that
daemonise, detach or start their own session are outside the controls. Use **Dev Servers** for
servers started elsewhere.

Closing this window leaves tasks running. Closing their terminal forwards interruption when
possible. If process identity is unavailable, inspect the original terminal. Nothing starts at
login, and no background watcher is installed.

Task records, custom commands and discovery caches stay on this Mac. Output goes to the terminal
and is never saved by the workflow. Detected URLs retain only their localhost origin, without
paths, credentials, query strings or fragments. Custom URLs may include paths but not credentials,
query strings or fragments. Keep secrets out of commands and URLs; use your existing environment
or secret manager. No API key fields are provided.

## Configuration

<!-- config:start (generated by scripts/readme-config.ts from info.plist; do not edit) -->
Open the workflow in Alfred Preferences → **Configure Workflow**.

| Setting | Default | What it does |
| --- | --- | --- |
| Keyword | `projects-server` | Open Projects Server. |
| Watched parent folders | `~/Projects` | One absolute folder path per line (~ is supported). Projects are discovered recursively on open and Refresh. Nothing runs automatically. |
| Discovery depth | `6` | Nested folder levels to inspect (0–12). Dependencies, hidden folders and build output are skipped. |
| Python executable | `python3` | Use the project's .venv/bin/python first, otherwise this executable. No environments or dependencies are installed. |
| Back shortcut | Hyper+B (`⌃⌥⇧⌘B`) | Hyper modifier checkboxes plus a Back key; turn Hyper off to use a custom shortcut instead. |
| Terminal application | Ghostty | Used for terminal commands and Open Terminal Here. Install the selected terminal separately. |
| Custom terminal executable | — | Only used when Custom executable is selected. |
| Custom terminal arguments (JSON) | `["-e","/bin/zsh","-lc","{command}"]` | JSON argument array. {command} is the command plus an interactive shell; {cwd} is the working folder. No shell interpolation is applied to the argument array. |
| Refresh interval (seconds) | `5` | Refresh task status only while this window is open; range 2–60 seconds. Project discovery runs on open and Refresh. |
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

Package: `dist/Projects Server.alfredworkflow`. Tests use temporary fixtures and stub process
creation/signals. They never run real project scripts or servers, access Keychain, or modify
real project files. See [TESTING.md](TESTING.md) for checks and on-screen limits.

## Credits and AI disclosure

Original implementation reusing this repository's shared native UI, sheets, navigation, process,
configuration and terminal helpers. Icon: the repository's original utility artwork; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Built with help from AI tools.
